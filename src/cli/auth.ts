import crypto from "node:crypto";
import http from "node:http";
import { z } from "zod";

const linkedInTokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
});

const linkedInUserInfoSchema = z.object({
  sub: z.string().min(1),
  name: z.string().optional(),
});

const threadsShortTokenSchema = z.object({
  access_token: z.string().min(1),
  user_id: z.union([z.string(), z.number()]).transform(String),
});

const threadsLongTokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
});

export interface OAuthUrlOptions {
  clientId: string;
  redirectUri: string;
  state: string;
}

export interface OAuthExchangeOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
}

export interface LinkedInAuthResult {
  accessToken: string;
  authorUrn: string;
  expiresIn?: number;
  name?: string;
}

export interface ThreadsAuthResult {
  accessToken: string;
  userId: string;
  expiresIn?: number;
  longLived: boolean;
}

export function buildLinkedInAuthUrl(opts: OAuthUrlOptions): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    state: opts.state,
    scope: "openid profile w_member_social",
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

export async function exchangeLinkedInCode(
  opts: OAuthExchangeOptions,
  fetchImpl: typeof fetch = fetch
): Promise<LinkedInAuthResult> {
  const tokenParams = new URLSearchParams({
    grant_type: "authorization_code",
    code: opts.code,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    redirect_uri: opts.redirectUri,
  });

  const tokenRes = await fetchImpl("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenParams.toString(),
    signal: AbortSignal.timeout(12_000),
  });

  if (!tokenRes.ok) {
    throw new Error(`LinkedIn token exchange failed with HTTP ${tokenRes.status}`);
  }

  const parsedToken = linkedInTokenSchema.safeParse(await tokenRes.json());
  if (!parsedToken.success) {
    throw new Error("Unexpected LinkedIn token response");
  }

  const userRes = await fetchImpl("https://api.linkedin.com/v2/userinfo", {
    headers: {
      Authorization: `Bearer ${parsedToken.data.access_token}`,
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (!userRes.ok) {
    throw new Error(`LinkedIn userinfo request failed with HTTP ${userRes.status}`);
  }

  const parsedUser = linkedInUserInfoSchema.safeParse(await userRes.json());
  if (!parsedUser.success) {
    throw new Error("Unexpected LinkedIn userinfo response");
  }

  return {
    accessToken: parsedToken.data.access_token,
    authorUrn: `urn:li:person:${parsedUser.data.sub}`,
    expiresIn: parsedToken.data.expires_in,
    name: parsedUser.data.name,
  };
}

export function buildThreadsAuthUrl(opts: OAuthUrlOptions): string {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    scope: "threads_basic,threads_content_publish",
    response_type: "code",
    state: opts.state,
  });
  return `https://threads.net/oauth/authorize?${params.toString()}`;
}

export async function exchangeThreadsCode(
  opts: OAuthExchangeOptions,
  fetchImpl: typeof fetch = fetch
): Promise<ThreadsAuthResult> {
  const tokenParams = new URLSearchParams({
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    grant_type: "authorization_code",
    redirect_uri: opts.redirectUri,
    code: opts.code,
  });

  const shortRes = await fetchImpl("https://graph.threads.net/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenParams.toString(),
    signal: AbortSignal.timeout(12_000),
  });

  if (!shortRes.ok) {
    throw new Error(`Threads token exchange failed with HTTP ${shortRes.status}`);
  }

  const parsedShort = threadsShortTokenSchema.safeParse(await shortRes.json());
  if (!parsedShort.success) {
    throw new Error("Unexpected Threads token response");
  }

  const longParams = new URLSearchParams({
    grant_type: "th_exchange_token",
    client_secret: opts.clientSecret,
    access_token: parsedShort.data.access_token,
  });

  const longRes = await fetchImpl(
    `https://graph.threads.net/access_token?${longParams.toString()}`,
    {
      method: "GET",
      signal: AbortSignal.timeout(12_000),
    }
  );

  if (longRes.ok) {
    const parsedLong = threadsLongTokenSchema.safeParse(await longRes.json());
    if (parsedLong.success) {
      return {
        accessToken: parsedLong.data.access_token,
        userId: parsedShort.data.user_id,
        expiresIn: parsedLong.data.expires_in,
        longLived: true,
      };
    }
  }

  return {
    accessToken: parsedShort.data.access_token,
    userId: parsedShort.data.user_id,
    longLived: false,
  };
}

interface ParsedCliFlags {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  port: number;
  code?: string;
}

export function parseAuthFlags(args: string[]): ParsedCliFlags {
  const flags: ParsedCliFlags = { port: 8787 };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const next = args[i + 1];
    if (arg === "--client-id" && next) {
      flags.clientId = next;
      i++;
    } else if (arg === "--client-secret" && next) {
      flags.clientSecret = next;
      i++;
    } else if (arg === "--redirect-uri" && next) {
      flags.redirectUri = next;
      i++;
    } else if (arg === "--port" && next) {
      const parsed = Number.parseInt(next, 10);
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
        flags.port = parsed;
      }
      i++;
    } else if (arg === "--code" && next) {
      flags.code = next;
      i++;
    }
  }
  return flags;
}

function waitForOAuthCallback(port: number, expectedState: string, timeoutMs = 180_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
      if (reqUrl.pathname !== "/callback") {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }

      const error = reqUrl.searchParams.get("error");
      if (error) {
        const desc = reqUrl.searchParams.get("error_description") || error;
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end(`Authorization failed: ${desc}`);
        cleanup();
        reject(new Error(`OAuth authorization failed: ${desc}`));
        return;
      }

      const state = reqUrl.searchParams.get("state");
      const code = reqUrl.searchParams.get("code");
      if (!code || state !== expectedState) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Invalid OAuth callback (missing code or state mismatch).");
        cleanup();
        reject(new Error("Invalid OAuth callback (missing code or state mismatch)."));
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<!doctype html><html><body style='font-family:system-ui;padding:2rem'><h2>DevCastMCP Authorized</h2><p>You can close this window and return to your terminal.</p></body></html>"
      );
      cleanup();
      resolve(code);
    });

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timed out waiting for OAuth callback."));
    }, timeoutMs);

    function cleanup(): void {
      clearTimeout(timer);
      server.close();
    }

    server.on("error", (err) => {
      cleanup();
      reject(err);
    });

    server.listen(port, "127.0.0.1");
  });
}

export function printCliHelp(): void {
  console.log(`devcast-mcp — Open-source BYOK MCP server for 12 official developer & social APIs

Usage:
  devcast-mcp                         Start the stdio MCP server (default)
  devcast-mcp auth linkedin [options] Interactive OAuth helper for LINKEDIN_ACCESS_TOKEN & LINKEDIN_AUTHOR_URN
  devcast-mcp auth threads  [options] Interactive OAuth helper for THREADS_ACCESS_TOKEN & THREADS_USER_ID
  devcast-mcp --version               Print version
  devcast-mcp --help                  Print this help message

Auth Options:
  --client-id <id>          App Client ID (or env LINKEDIN_CLIENT_ID / THREADS_APP_ID)
  --client-secret <secret>  App Client Secret (or env LINKEDIN_CLIENT_SECRET / THREADS_APP_SECRET)
  --redirect-uri <uri>      OAuth redirect URI (default: http://127.0.0.1:8787/callback)
  --port <port>             Local callback listener port (default: 8787)
  --code <code>             Exchange an authorization code directly (useful for HTTPS redirect URIs)
`);
}

export async function runAuthCommand(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const provider = args[0];
  if (provider !== "linkedin" && provider !== "threads") {
    console.error("Usage: devcast-mcp auth <linkedin|threads> [options]");
    process.exitCode = 1;
    return;
  }

  const flags = parseAuthFlags(args.slice(1));
  const redirectUri = flags.redirectUri || `http://127.0.0.1:${flags.port}/callback`;

  if (provider === "linkedin") {
    const clientId = flags.clientId || env.LINKEDIN_CLIENT_ID?.trim();
    const clientSecret = flags.clientSecret || env.LINKEDIN_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new Error(
        "Missing LinkedIn app credentials. Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET or pass --client-id and --client-secret."
      );
    }

    let code = flags.code;
    if (!code) {
      const state = crypto.randomBytes(16).toString("hex");
      const authUrl = buildLinkedInAuthUrl({ clientId, redirectUri, state });
      console.log("\n1. Ensure this redirect URI is added in your LinkedIn Developer App:");
      console.log(`   ${redirectUri}`);
      console.log("\n2. Open this URL in your browser to authorize:\n");
      console.log(`   ${authUrl}\n`);
      console.log(`Waiting for callback on http://127.0.0.1:${flags.port}/callback ...`);
      code = await waitForOAuthCallback(flags.port, state);
    }

    const result = await exchangeLinkedInCode(
      { clientId, clientSecret, redirectUri, code },
      fetchImpl
    );

    console.log("\nLinkedIn authorization succeeded! Add these to your .env or MCP config:\n");
    if (result.name) {
      console.log(`# Authorized as: ${result.name}`);
    }
    if (result.expiresIn) {
      console.log(`# Expires in ~${Math.round(result.expiresIn / 86400)} days`);
    }
    console.log(`LINKEDIN_ACCESS_TOKEN=${result.accessToken}`);
    console.log(`LINKEDIN_AUTHOR_URN=${result.authorUrn}\n`);
    return;
  }

  const clientId = flags.clientId || env.THREADS_APP_ID?.trim() || env.THREADS_CLIENT_ID?.trim();
  const clientSecret =
    flags.clientSecret || env.THREADS_APP_SECRET?.trim() || env.THREADS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing Threads app credentials. Set THREADS_APP_ID and THREADS_APP_SECRET or pass --client-id and --client-secret."
    );
  }

  let code = flags.code;
  if (!code) {
    const state = crypto.randomBytes(16).toString("hex");
    const authUrl = buildThreadsAuthUrl({ clientId, redirectUri, state });
    console.log("\n1. Ensure this redirect URI is added in your Meta Threads App:");
    console.log(`   ${redirectUri}`);
    console.log("   (If Meta requires HTTPS, use your HTTPS redirect URI and rerun with --code <CODE>.)");
    console.log("\n2. Open this URL in your browser to authorize:\n");
    console.log(`   ${authUrl}\n`);
    console.log(`Waiting for callback on http://127.0.0.1:${flags.port}/callback ...`);
    code = await waitForOAuthCallback(flags.port, state);
  }

  const result = await exchangeThreadsCode(
    { clientId, clientSecret, redirectUri, code },
    fetchImpl
  );

  console.log("\nThreads authorization succeeded! Add these to your .env or MCP config:\n");
  if (result.longLived && result.expiresIn) {
    console.log(`# Long-lived token (~${Math.round(result.expiresIn / 86400)} days)`);
  } else {
    console.log("# Short-lived token (long-lived exchange skipped or unavailable)");
  }
  console.log(`THREADS_USER_ID=${result.userId}`);
  console.log(`THREADS_ACCESS_TOKEN=${result.accessToken}\n`);
}
