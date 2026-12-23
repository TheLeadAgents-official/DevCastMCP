import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";

const threadsIdSchema = z.object({
  id: z.string().min(1),
});

function appendUrlIfPresent(req: PlatformPublishRequest): string {
  if (!req.url || req.text.includes(req.url)) return req.text;
  return `${req.text}\n\n${req.url}`;
}

export const threadsProvider: SocialProvider = {
  id: "threads",
  name: "Threads (Meta)",
  freeApi: true,
  maxChars: 500,
  supportsTitle: false,
  requiredEnv: ["THREADS_USER_ID", "THREADS_ACCESS_TOKEN"],
  notes: "Free Meta Threads API (threads_content_publish, 250 posts/24h). No App Review needed for own account.",

  isConfigured(env) {
    return Boolean(env.THREADS_USER_ID?.trim() && env.THREADS_ACCESS_TOKEN?.trim());
  },

  formatText(req) {
    return appendUrlIfPresent(req);
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const userId = env.THREADS_USER_ID?.trim();
    const token = env.THREADS_ACCESS_TOKEN?.trim();
    if (!userId || !token) {
      return {
        platform: "threads",
        ok: false,
        dryRun: false,
        error: "THREADS_USER_ID and THREADS_ACCESS_TOKEN are required.",
      };
    }

    const createParams = new URLSearchParams({
      media_type: "TEXT",
      text: this.formatText(req),
      access_token: token,
    });

    const createRes = await fetchImpl(
      `https://graph.threads.net/v1.0/${encodeURIComponent(userId)}/threads`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: createParams.toString(),
        signal: AbortSignal.timeout(12_000),
      }
    );

    if (!createRes.ok) {
      return {
        platform: "threads",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Threads container creation", createRes),
      };
    }

    const created = threadsIdSchema.safeParse(await createRes.json());
    if (!created.success) {
      return {
        platform: "threads",
        ok: false,
        dryRun: false,
        error: "Unexpected Threads container response",
      };
    }

    const publishParams = new URLSearchParams({
      creation_id: created.data.id,
      access_token: token,
    });

    const publishRes = await fetchImpl(
      `https://graph.threads.net/v1.0/${encodeURIComponent(userId)}/threads_publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: publishParams.toString(),
        signal: AbortSignal.timeout(12_000),
      }
    );

    if (!publishRes.ok) {
      return {
        platform: "threads",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Threads publish", publishRes),
      };
    }

    const published = threadsIdSchema.safeParse(await publishRes.json());
    if (!published.success) {
      return {
        platform: "threads",
        ok: false,
        dryRun: false,
        error: "Unexpected Threads publish response",
      };
    }

    return {
      platform: "threads",
      ok: true,
      dryRun: false,
      id: published.data.id,
    };
  },
};
