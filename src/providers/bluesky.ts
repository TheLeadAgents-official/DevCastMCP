import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";

const sessionSchema = z.object({
  accessJwt: z.string().min(1),
  did: z.string().min(1),
});

const recordSchema = z.object({
  uri: z.string().min(1),
  cid: z.string().optional(),
});

function appendUrlIfPresent(req: PlatformPublishRequest): string {
  if (!req.url || req.text.includes(req.url)) return req.text;
  return `${req.text}\n\n${req.url}`;
}

export const blueskyProvider: SocialProvider = {
  id: "bluesky",
  name: "Bluesky (AT Protocol)",
  freeApi: true,
  maxChars: 300,
  supportsTitle: false,
  requiredEnv: ["BLUESKY_IDENTIFIER", "BLUESKY_APP_PASSWORD"],
  notes: "Free open API via Bluesky App Password (no developer fees or review).",

  isConfigured(env) {
    return Boolean(env.BLUESKY_IDENTIFIER?.trim() && env.BLUESKY_APP_PASSWORD?.trim());
  },

  formatText(req) {
    return appendUrlIfPresent(req);
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const identifier = env.BLUESKY_IDENTIFIER?.trim();
    const password = env.BLUESKY_APP_PASSWORD?.trim();
    const serviceUrl = (env.BLUESKY_SERVICE_URL?.trim() || "https://bsky.social").replace(/\/+$/, "");

    if (!identifier || !password) {
      return {
        platform: "bluesky",
        ok: false,
        dryRun: false,
        error: "BLUESKY_IDENTIFIER and BLUESKY_APP_PASSWORD are required.",
      };
    }

    const sessionRes = await fetchImpl(`${serviceUrl}/xrpc/com.atproto.server.createSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier, password }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!sessionRes.ok) {
      return {
        platform: "bluesky",
        ok: false,
        dryRun: false,
        error: `Bluesky auth returned HTTP ${sessionRes.status}`,
      };
    }

    const session = sessionSchema.safeParse(await sessionRes.json());
    if (!session.success) {
      return {
        platform: "bluesky",
        ok: false,
        dryRun: false,
        error: "Unexpected Bluesky session response",
      };
    }

    const postRes = await fetchImpl(`${serviceUrl}/xrpc/com.atproto.repo.createRecord`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.data.accessJwt}`,
      },
      body: JSON.stringify({
        repo: session.data.did,
        collection: "app.bsky.feed.post",
        record: {
          $type: "app.bsky.feed.post",
          text: this.formatText(req),
          createdAt: new Date().toISOString(),
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!postRes.ok) {
      return {
        platform: "bluesky",
        ok: false,
        dryRun: false,
        error: `Bluesky post returned HTTP ${postRes.status}`,
      };
    }

    const record = recordSchema.safeParse(await postRes.json());
    if (!record.success) {
      return {
        platform: "bluesky",
        ok: false,
        dryRun: false,
        error: "Unexpected Bluesky post response",
      };
    }

    const rkey = record.data.uri.split("/").pop();
    return {
      platform: "bluesky",
      ok: true,
      dryRun: false,
      id: record.data.uri,
      url: rkey ? `https://bsky.app/profile/${identifier}/post/${rkey}` : undefined,
    };
  },
};
