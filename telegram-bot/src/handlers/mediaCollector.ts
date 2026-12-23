import { Context, InlineKeyboard } from "grammy";
import { logger } from "../logger";
import { friendlyError } from "../utils/friendlyError";
import { safeSend, safeEdit } from "../utils/safeSend";
import { Session, emptyBatch, sessionStore } from "../state/sessionStore";
import { downloadFile } from "../utils/telegramMedia";
import { processAllMedia, transcribeVoice } from "../services/geminiService";
import { getProjects, getTags, getContributors } from "../services/strapiService";
import { showProjectKeyboard } from "./projectSelector";

const RETRY_KEYBOARD = new InlineKeyboard().text("🔄 Retry", "action:retry");
const MAX_IMAGES = 10;
// Photos arriving in these phases join the current post without starting processing
const LATE_PHOTO_PHASES = ["awaiting_context", "processing", "selecting_project"];

// New input after a failed post starts a new one
function openSession(chatId: number): { session: Session; droppedNote: string } {
  const dropped = sessionStore.get(chatId)?.phase === "failed";
  if (dropped) sessionStore.reset(chatId);
  return {
    session: sessionStore.getOrCreate(chatId),
    droppedNote: dropped ? "The previous post failed, so I dropped it and started a new one.\n" : "",
  };
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

// One reply for everything received since the last summary
function takeBatchSummary(session: Session): string {
  const { photos, voices, texts, skipped, failed } = session.batch;
  session.batch = emptyBatch();

  const got = [
    photos > 0 && skipped === 0 ? count(photos, "photo") : "",
    voices > 0 ? count(voices, "voice message") : "",
    texts > 0 ? count(texts, "text") : "",
  ].filter(Boolean);

  return [
    skipped > 0
      ? `You sent ${session.photosReceived} photos. I'll use the first ${MAX_IMAGES} and skip the rest.`
      : "",
    got.length > 0 ? `Got ${got.join(", ")}.` : "",
    failed > 0 ? `${count(failed, "photo")} failed to download. Please send again.` : "",
  ].filter(Boolean).join(" ");
}

export async function handleVoice(ctx: Context): Promise<void> {
  const chatId = ctx.chat?.id;
  if (!chatId) return;

  const { session, droppedNote } = openSession(chatId);

  // Voice while reviewing draft → treat as edit instruction
  if (session.phase === "reviewing_draft" || session.phase === "awaiting_edit") {
    const voice = ctx.message?.voice;
    if (!voice) return;
    try {
      const buffer = await downloadFile(ctx.api, voice.file_id);
      const processingMsg = await ctx.api.sendMessage(chatId, "Transcribing...");
      const transcript = await transcribeVoice(buffer);
      await ctx.api.editMessageText(chatId, processingMsg.message_id, `🎙 "${transcript}"`);
      // Delegate to edit handler with transcribed text
      const { handleVoiceEdit } = await import("./editHandler");
      await handleVoiceEdit(ctx, chatId, transcript);
    } catch (err) {
      logger.error({ err }, "Voice edit error");
      await ctx.reply(friendlyError(err));
    }
    return;
  }

  // If waiting for context after image-only, handle voice as the context
  if (session.phase === "awaiting_context") {
    const voice = ctx.message?.voice;
    if (!voice) return;
    await flushLatePhotos(ctx, chatId, session);
    try {
      const buffer = await downloadFile(ctx.api, voice.file_id);
      const processingMsg = await ctx.api.sendMessage(chatId, "Transcribing...");
      const transcript = await transcribeVoice(buffer);
      session.voiceBuffers.push(buffer);
      session.transcripts.push(transcript);
      await ctx.api.editMessageText(chatId, processingMsg.message_id, `🎙 "${transcript}"`);
      await runFullProcessing(ctx, chatId);
    } catch (err) {
      logger.error({ err }, "Voice context error");
      await ctx.reply(friendlyError(err));
      sessionStore.reset(chatId);
    }
    return;
  }

  if (!["idle", "collecting"].includes(session.phase)) return;

  const voice = ctx.message?.voice;
  if (!voice) return;

  const isFirst = session.phase === "idle";
  session.phase = "collecting";
  sessionStore.clearMediaTimer(chatId); // don't process while still downloading
  try {
    const buffer = await downloadFile(ctx.api, voice.file_id);
    session.voiceBuffers.push(buffer);
    session.batch.voices++;
    if (isFirst) await safeSend(ctx, chatId, `${droppedNote}🎙 Got it! Waiting a moment for more media...`);
  } catch (err) {
    logger.error({ err }, "Failed to download voice");
    await safeSend(ctx, chatId, `${droppedNote}Failed to download voice message. Please try again.`);
  }

  scheduleProcessing(ctx, chatId);
}

export async function handlePhoto(ctx: Context): Promise<void> {
  const chatId = ctx.chat?.id;
  if (!chatId) return;

  // Updates are handled one at a time, so a photo sent while the draft was being generated
  // gets here only after the draft (or the error) is shown. It still belongs to that post.
  const current = sessionStore.get(chatId);
  const sentWhileProcessing = current !== undefined
    && ["reviewing_draft", "failed"].includes(current.phase)
    && (ctx.message?.date ?? Infinity) <= current.processedAt;

  const { session, droppedNote } = sentWhileProcessing ? { session: current, droppedNote: "" } : openSession(chatId);

  const isLate = sentWhileProcessing || LATE_PHOTO_PHASES.includes(session.phase);
  if (!isLate && !["idle", "collecting"].includes(session.phase)) return;

  const photos = ctx.message?.photo;
  const photo = photos?.[photos.length - 1];
  if (!photo) return;

  const isFirst = session.phase === "idle";
  if (isFirst) session.phase = "collecting";
  sessionStore.clearMediaTimer(chatId); // don't process while still downloading
  session.photosReceived++;

  if (session.imageBuffers.length >= MAX_IMAGES) {
    session.batch.skipped++;
  } else {
    try {
      const buffer = await downloadFile(ctx.api, photo.file_id);
      session.imageBuffers.push(buffer);
      session.batch.photos++;
    } catch (err) {
      logger.error({ err }, "Failed to download photo");
      session.batch.failed++;
    }
  }

  // The post can expire during the download
  if (sessionStore.get(chatId) !== session) {
    await safeSend(ctx, chatId, "This post has expired. Please send the photos and text again.");
    return;
  }

  if (isFirst) await safeSend(ctx, chatId, `${droppedNote}📸 Got it! Waiting a moment for more media...`);

  if (isLate) {
    sessionStore.setMediaTimer(chatId, () => void flushLatePhotos(ctx, chatId, session));
  } else {
    scheduleProcessing(ctx, chatId);
  }
}

// Send a waiting late-photo summary now, before a button press moves the post on
export async function flushPendingPhotos(ctx: Context): Promise<void> {
  const chatId = ctx.chat?.id;
  const session = chatId ? sessionStore.get(chatId) : undefined;
  if (!chatId || !session || session.phase === "collecting") return;
  await flushLatePhotos(ctx, chatId, session);
}

// Summarize photos that arrived after collection ended, without starting processing
async function flushLatePhotos(ctx: Context, chatId: number, session: Session): Promise<void> {
  sessionStore.clearMediaTimer(chatId);
  const summary = takeBatchSummary(session);
  if (summary) await safeSend(ctx, chatId, `📸 ${summary}`);
}

// Called from editHandler when user sends text while in awaiting_context
export async function handleTextContext(ctx: Context, chatId: number, text: string): Promise<void> {
  const session = sessionStore.get(chatId);
  if (!session || session.phase !== "awaiting_context") return;

  await flushLatePhotos(ctx, chatId, session);
  session.textInputs.push(text);
  await safeSend(ctx, chatId, "✏️ Got it!");

  try {
    await runFullProcessing(ctx, chatId);
  } catch (err) {
    logger.error({ err }, "Text context error");
    await ctx.api.sendMessage(chatId, friendlyError(err));
    sessionStore.reset(chatId);
  }
}

// Called from editHandler to start a session from a plain text message
export async function handleTextAsInput(ctx: Context, chatId: number, text: string): Promise<void> {
  const { session, droppedNote } = openSession(chatId);
  const isFirst = session.phase === "idle";
  session.textInputs.push(text);
  session.batch.texts++;
  session.phase = "collecting";
  if (isFirst) await safeSend(ctx, chatId, `${droppedNote}✏️ Got it! Waiting a moment for more media...`);
  scheduleProcessing(ctx, chatId);
}

function scheduleProcessing(ctx: Context, chatId: number): void {
  sessionStore.setMediaTimer(chatId, () => {
    // Runs outside the bot's error handler, so a rejection here would crash the process
    triggerProcessing(ctx, chatId).catch((err) => logger.error({ err }, "Processing error"));
  });
}

async function triggerProcessing(ctx: Context, chatId: number): Promise<void> {
  const session = sessionStore.get(chatId);
  if (!session || session.phase !== "collecting") return;

  const summary = takeBatchSummary(session);
  const hasContent = session.voiceBuffers.length > 0 || session.imageBuffers.length > 0 || session.textInputs.length > 0;
  if (!hasContent) {
    sessionStore.reset(chatId);
    if (summary) await safeSend(ctx, chatId, summary);
    return;
  }

  // Image(s) only with no voice or text — ask for context before generating
  if (session.voiceBuffers.length === 0 && session.textInputs.length === 0) {
    session.phase = "awaiting_context";
    await safeSend(
      ctx,
      chatId,
      `${summary} Now send a voice note or write a short description so I can create a blog post.`
    );
    return;
  }

  session.phase = "processing"; // media arriving during the summary must not reopen collection
  if (summary) await safeSend(ctx, chatId, summary);

  await runFullProcessing(ctx, chatId);
}

// Transcribe voice + fetch Strapi lookup data, then show project keyboard.
// Draft generation is deferred until after project selection (saves one LLM call,
// and the project context makes the draft better).
async function runFullProcessing(ctx: Context, chatId: number): Promise<void> {
  const session = sessionStore.get(chatId);
  if (!session) return;

  session.phase = "processing";
  const voiceToTranscribe = session.transcripts.length > 0 ? [] : session.voiceBuffers;
  const statusText = voiceToTranscribe.length > 0 ? "Transcribing..." : "⏳";
  const processingMsgId = await safeSend(ctx, chatId, statusText);

  try {

    const [mediaResult, projects, tags, contributors] = await Promise.all([
      processAllMedia(voiceToTranscribe),
      getProjects(),
      getTags(),
      getContributors(),
    ]);

    session.transcripts = [...session.transcripts, ...mediaResult.transcripts];
    session.availableProjects = projects;
    session.allTags = tags;
    session.allContributors = contributors;
    logger.debug({ tags, contributors: contributors.map((c) => c.fullName) }, "Strapi data loaded");

    // Show voice transcripts (edit the "Transcribing..." message), or delete it if no voice
    if (session.transcripts.length > 0) {
      const transcriptText = session.transcripts.map((t) => `🎙 "${t}"`).join("\n");
      await safeEdit(ctx, chatId, processingMsgId, transcriptText);
    } else if (processingMsgId !== null) {
      await ctx.api.deleteMessage(chatId, processingMsgId);
    }

    // Show project keyboard — draft is generated after project is selected
    await showProjectKeyboard(ctx, chatId, session);
  } catch (err: unknown) {
    logger.error({ err }, "Processing error");
    session.phase = "failed";
    session.retryAction = "processing";
    await safeEdit(ctx, chatId, processingMsgId, friendlyError(err), RETRY_KEYBOARD);
  }
}

export async function retryProcessing(ctx: Context, chatId: number): Promise<void> {
  const session = sessionStore.get(chatId);
  if (!session || session.retryAction !== "processing") return;
  session.transcripts = [];
  await runFullProcessing(ctx, chatId);
}
