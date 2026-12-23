# Contributing to DevCastMCP

Thanks for considering a contribution to **DevCastMCP**!

## Guiding Principles

1. **Official APIs Only:** Every provider must use a documented, compliant official API—no scraping, headless browser automation, or reverse-engineered private endpoints.
2. **BYOK & Local-First:** Credentials stay in the user's local environment variables. Never log secrets or send telemetry.
3. **Safe by Default:** `publish_post` always defaults to `dryRun: true`.
4. **Minimal Dependencies:** Prefer Node 20 built-ins (`fetch`, `node:crypto`, `node:http`) plus `zod`, `marked` and `@modelcontextprotocol/sdk`.

## Local Setup

```bash
git clone https://github.com/TheLeadAgents-official/DevCastMCP.git
cd DevCastMCP
pnpm install
pnpm check-types
pnpm test
pnpm build
```

## Adding a New Platform Provider

1. Add the platform ID to `PLATFORM_IDS` in `src/types.ts`.
2. Create `src/providers/<platform>.ts` implementing `SocialProvider` with `AbortSignal.timeout(...)` and Zod response validation.
3. Register the provider in `src/providers/index.ts`.
4. Add contract tests in `src/__tests__/providers.test.ts` (mocking `fetch`, never making live network calls).
5. Document required env vars in `.env.example` and the table in `README.md`.

## Pull Requests

- Keep PRs focused and well-tested.
- Ensure `pnpm check-types`, `pnpm test`, and `pnpm build` all pass before opening your PR.
