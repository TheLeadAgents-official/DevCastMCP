import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";

function formatDiscordContent(req: PlatformPublishRequest): string {
  const parts: string[] = [];
  if (req.title) parts.push(`**${req.title}**`);
  parts.push(req.text);
  if (req.url && !req.text.includes(req.url)) parts.push(req.url);
  return parts.join("\n\n");
}

export const discordProvider: SocialProvider = {
  id: "discord",
  name: "Discord (Webhook)",
  freeApi: true,
  maxChars: 2000,
  supportsTitle: true,
  requiredEnv: ["DISCORD_WEBHOOK_URL"],
  notes: "Free Discord channel webhook (Server Settings -> Integrations -> Webhooks). Zero OAuth required.",

  isConfigured(env) {
    return Boolean(env.DISCORD_WEBHOOK_URL?.trim());
  },

  formatText(req) {
    return formatDiscordContent(req);
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const webhookUrl = env.DISCORD_WEBHOOK_URL?.trim();
    if (!webhookUrl) {
      return {
        platform: "discord",
        ok: false,
        dryRun: false,
        error: "DISCORD_WEBHOOK_URL is not set.",
      };
    }

    const url = webhookUrl.includes("?") ? `${webhookUrl}&wait=true` : `${webhookUrl}?wait=true`;
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: this.formatText(req),
        // Leaves out "everyone", so generated text can never ping a whole server.
        allowed_mentions: { parse: ["users", "roles"] },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return {
        platform: "discord",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Discord webhook", res),
      };
    }

    const body = (await res.json().catch(() => null)) as { id?: string } | null;
    return {
      platform: "discord",
      ok: true,
      dryRun: false,
      id: body?.id,
    };
  },
};
