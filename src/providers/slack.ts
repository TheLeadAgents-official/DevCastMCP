import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";

function formatSlackText(req: PlatformPublishRequest): string {
  const parts: string[] = [];
  if (req.title) parts.push(`*${req.title}*`);
  parts.push(req.text);
  if (req.url && !req.text.includes(req.url)) parts.push(req.url);
  return parts.join("\n\n");
}

export const slackProvider: SocialProvider = {
  id: "slack",
  name: "Slack (Incoming Webhook)",
  freeApi: true,
  maxChars: 40_000,
  supportsTitle: true,
  requiredEnv: ["SLACK_WEBHOOK_URL"],
  notes: "Free Slack Incoming Webhook URL for posting release updates into team or community channels.",

  isConfigured(env) {
    return Boolean(env.SLACK_WEBHOOK_URL?.trim());
  },

  formatText(req) {
    return formatSlackText(req);
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const webhookUrl = env.SLACK_WEBHOOK_URL?.trim();
    if (!webhookUrl) {
      return {
        platform: "slack",
        ok: false,
        dryRun: false,
        error: "SLACK_WEBHOOK_URL is not set.",
      };
    }

    const res = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: this.formatText(req) }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return {
        platform: "slack",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Slack webhook", res),
      };
    }

    return {
      platform: "slack",
      ok: true,
      dryRun: false,
    };
  },
};
