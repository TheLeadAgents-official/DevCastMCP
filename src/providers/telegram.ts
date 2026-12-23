import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";

const telegramResponseSchema = z.object({
  ok: z.boolean(),
  result: z
    .object({
      message_id: z.number(),
    })
    .optional(),
});

function formatTelegramText(req: PlatformPublishRequest): string {
  const parts: string[] = [];
  if (req.title) parts.push(req.title);
  parts.push(req.text);
  if (req.url && !req.text.includes(req.url)) parts.push(req.url);
  return parts.join("\n\n");
}

export const telegramProvider: SocialProvider = {
  id: "telegram",
  name: "Telegram (Bot API)",
  freeApi: true,
  maxChars: 4096,
  supportsTitle: true,
  requiredEnv: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
  notes: "Free Telegram Bot API via @BotFather token + channel/group chat_id (e.g. @your_channel).",

  isConfigured(env) {
    return Boolean(env.TELEGRAM_BOT_TOKEN?.trim() && env.TELEGRAM_CHAT_ID?.trim());
  },

  formatText(req) {
    return formatTelegramText(req);
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const token = env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) {
      return {
        platform: "telegram",
        ok: false,
        dryRun: false,
        error: "TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required.",
      };
    }

    const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: this.formatText(req),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return {
        platform: "telegram",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Telegram Bot API", res),
      };
    }

    const parsed = telegramResponseSchema.safeParse(await res.json());
    if (!parsed.success || !parsed.data.ok) {
      return {
        platform: "telegram",
        ok: false,
        dryRun: false,
        error: "Unexpected Telegram Bot API response",
      };
    }

    return {
      platform: "telegram",
      ok: true,
      dryRun: false,
      id: parsed.data.result ? String(parsed.data.result.message_id) : undefined,
    };
  },
};
