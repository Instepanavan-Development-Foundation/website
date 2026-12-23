import { Context, InlineKeyboard } from "grammy";
import { logger } from "../logger";

// Status replies must never crash the bot or be mistaken for a failure of the work itself.
export async function safeSend(
  ctx: Context,
  chatId: number,
  text: string,
  keyboard?: InlineKeyboard
): Promise<number | null> {
  try {
    const msg = await ctx.api.sendMessage(chatId, text, { reply_markup: keyboard });
    return msg.message_id;
  } catch (err) {
    logger.error({ err }, "Failed to send reply");
    return null;
  }
}

// Replace a status message, or send a new one if it is missing or can't be edited.
export async function safeEdit(
  ctx: Context,
  chatId: number,
  messageId: number | null,
  text: string,
  keyboard?: InlineKeyboard
): Promise<void> {
  if (messageId !== null) {
    try {
      await ctx.api.editMessageText(chatId, messageId, text, { reply_markup: keyboard });
      return;
    } catch (err) {
      logger.error({ err }, "Failed to edit reply");
    }
  }
  await safeSend(ctx, chatId, text, keyboard);
}
