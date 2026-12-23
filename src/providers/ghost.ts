import { createHmac, createSecretKey } from "node:crypto";
import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";

const ghostResponseSchema = z.object({
  posts: z
    .array(
      z.object({
        id: z.string(),
        url: z.string().optional(),
      })
    )
    .min(1),
});

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function createGhostAdminJwt(adminApiKey: string): string | null {
  const parts = adminApiKey.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [keyId, hmacKeyHex] = parts;
  if (!/^[0-9a-fA-F]+$/.test(hmacKeyHex) || hmacKeyHex.length % 2 !== 0) return null;

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT", kid: keyId }));
  const payload = base64Url(JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" }));
  const signingKey = createSecretKey(Buffer.from(hmacKeyHex, "hex"));
  const signature = base64Url(
    createHmac("sha256", signingKey)
      .update(`${header}.${payload}`)
      .digest()
  );

  return `${header}.${payload}.${signature}`;
}

export const ghostProvider: SocialProvider = {
  id: "ghost",
  name: "Ghost (Admin API)",
  freeApi: true,
  maxChars: 100_000,
  supportsTitle: true,
  requiredEnv: ["GHOST_API_URL", "GHOST_ADMIN_API_KEY"],
  notes: "Free official Ghost Admin API (uses {id}:{hex_secret} Admin API Key, draft by default unless published=true).",

  isConfigured(env) {
    return Boolean(env.GHOST_API_URL?.trim() && env.GHOST_ADMIN_API_KEY?.trim());
  },

  formatText(req) {
    return req.text;
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const apiUrl = env.GHOST_API_URL?.trim().replace(/\/+$/, "");
    const adminKey = env.GHOST_ADMIN_API_KEY?.trim();

    if (!apiUrl || !adminKey) {
      return {
        platform: "ghost",
        ok: false,
        dryRun: false,
        error: "GHOST_API_URL and GHOST_ADMIN_API_KEY are required.",
      };
    }

    const jwt = createGhostAdminJwt(adminKey);
    if (!jwt) {
      return {
        platform: "ghost",
        ok: false,
        dryRun: false,
        error: "GHOST_ADMIN_API_KEY must be formatted as {id}:{hex_secret}.",
      };
    }

    const title = req.title?.trim() || req.text.split("\n")[0]?.slice(0, 120) || "Untitled Post";
    const lexical = JSON.stringify({
      root: {
        children: [
          {
            type: "markdown",
            version: 1,
            markdown: req.text,
          },
        ],
        direction: null,
        format: "",
        indent: 0,
        type: "root",
        version: 1,
      },
    });

    const res = await fetchImpl(`${apiUrl}/ghost/api/admin/posts/`, {
      method: "POST",
      headers: {
        Authorization: `Ghost ${jwt}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        posts: [
          {
            title,
            lexical,
            status: req.published ? "published" : "draft",
            tags: req.tags?.map((name) => ({ name })) ?? [],
            ...(req.canonicalUrl ? { canonical_url: req.canonicalUrl } : {}),
          },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return {
        platform: "ghost",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Ghost Admin API", res),
      };
    }

    const parsed = ghostResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      return {
        platform: "ghost",
        ok: false,
        dryRun: false,
        error: "Unexpected Ghost Admin API response",
      };
    }

    const post = parsed.data.posts[0];
    return {
      platform: "ghost",
      ok: true,
      dryRun: false,
      id: post?.id,
      url: post?.url,
    };
  },
};
