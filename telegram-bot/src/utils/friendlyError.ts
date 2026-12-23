export function friendlyError(err: unknown): string {
  const e = err as {
    status?: number;
    code?: string;
    error?: { code?: string; message?: string };
    message?: string;
  };

  const status = e.status ?? 0;
  const code = e.code ?? e.error?.code ?? "";
  const message = e.message ?? e.error?.message ?? "";

  // Gemini (check before generic 429 handler)
  if (status === 402 || message.includes("prepayment credits are depleted"))
    return "⚠️ The Gemini account is out of credit. Top it up at https://aistudio.google.com/billing, then press Retry.";
  if (status === 503 || (status === 429 && message.includes("generativelanguage")))
    return "⚠️ Gemini is overloaded right now. Please try again in a moment.";
  if (status === 400 && message.includes("API key not valid"))
    return "⚠️ Gemini API key is invalid. Check GOOGLE_API_KEY in .env";
  if (status === 429 && message.includes("RESOURCE_EXHAUSTED"))
    return "⚠️ Gemini daily quota exceeded. Enable billing at aistudio.google.com or wait until tomorrow.";

  // Strapi
  if (message.includes("STRAPI") || message.includes("api/blogs") || message.includes("api/upload"))
    return "⚠️ Failed to publish to Strapi. Check STRAPI_API_TOKEN or server status.";
  if (status === 401 || status === 403)
    return "⚠️ Strapi API token is invalid or expired. Regenerate it in Strapi admin.";

  // Network
  if (code === "ECONNREFUSED" || code === "ENOTFOUND")
    return "⚠️ Cannot reach a required service. Check your network/server.";

  return "Something went wrong. Please try again.";
}
