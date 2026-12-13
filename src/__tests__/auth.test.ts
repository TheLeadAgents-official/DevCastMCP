import { describe, it, expect, vi } from "vitest";
import {
  buildLinkedInAuthUrl,
  buildThreadsAuthUrl,
  exchangeLinkedInCode,
  exchangeThreadsCode,
  parseAuthFlags,
} from "../cli/auth.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("DevCastMCP OAuth helper CLI", () => {
  it("builds valid LinkedIn and Threads authorization URLs", () => {
    const liUrl = new URL(
      buildLinkedInAuthUrl({
        clientId: "li-client",
        redirectUri: "http://127.0.0.1:8787/callback",
        state: "state-123",
      })
    );
    expect(liUrl.origin).toBe("https://www.linkedin.com");
    expect(liUrl.pathname).toBe("/oauth/v2/authorization");
    expect(liUrl.searchParams.get("scope")).toContain("w_member_social");
    expect(liUrl.searchParams.get("state")).toBe("state-123");

    const thUrl = new URL(
      buildThreadsAuthUrl({
        clientId: "th-app",
        redirectUri: "https://example.com/callback",
        state: "state-456",
      })
    );
    expect(thUrl.origin).toBe("https://threads.net");
    expect(thUrl.searchParams.get("scope")).toBe("threads_basic,threads_content_publish");
    expect(thUrl.searchParams.get("state")).toBe("state-456");
  });

  it("exchanges a LinkedIn auth code for access token and person URN", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === "https://www.linkedin.com/oauth/v2/accessToken") {
        return jsonResponse({ access_token: "li-tok-1", expires_in: 5184000 });
      }
      if (url === "https://api.linkedin.com/v2/userinfo") {
        return jsonResponse({ sub: "memberABC", name: "Ada Lovelace" });
      }
      return jsonResponse({ error: "unexpected" }, 404);
    });

    const result = await exchangeLinkedInCode(
      {
        clientId: "li-client",
        clientSecret: "li-secret",
        redirectUri: "http://127.0.0.1:8787/callback",
        code: "auth-code-1",
      },
      fetchMock
    );

    expect(result.accessToken).toBe("li-tok-1");
    expect(result.authorUrn).toBe("urn:li:person:memberABC");
    expect(result.name).toBe("Ada Lovelace");
    expect(result.expiresIn).toBe(5184000);
  });

  it("exchanges a Threads auth code for a long-lived token and user ID", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === "https://graph.threads.net/oauth/access_token") {
        return jsonResponse({ access_token: "short-tok", user_id: 987654321 });
      }
      if (url.startsWith("https://graph.threads.net/access_token?")) {
        return jsonResponse({ access_token: "long-tok-60d", expires_in: 5184000 });
      }
      return jsonResponse({ error: "unexpected" }, 404);
    });

    const result = await exchangeThreadsCode(
      {
        clientId: "th-app",
        clientSecret: "th-secret",
        redirectUri: "https://example.com/callback",
        code: "th-code-1",
      },
      fetchMock
    );

    expect(result.userId).toBe("987654321");
    expect(result.accessToken).toBe("long-tok-60d");
    expect(result.longLived).toBe(true);
    expect(result.expiresIn).toBe(5184000);
  });

  it("parses CLI flags cleanly", () => {
    const flags = parseAuthFlags([
      "--client-id",
      "cid",
      "--client-secret",
      "csec",
      "--port",
      "9090",
      "--code",
      "abc",
    ]);
    expect(flags).toEqual({
      clientId: "cid",
      clientSecret: "csec",
      port: 9090,
      code: "abc",
    });
  });
});
