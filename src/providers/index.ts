import type {
  PlatformCapability,
  PlatformId,
  PlatformPreview,
  PlatformPublishResult,
  PublishInput,
  SocialProvider,
} from "../types.js";
import { blueskyProvider } from "./bluesky.js";
import { devtoProvider } from "./devto.js";
import { discordProvider } from "./discord.js";
import { ghostProvider } from "./ghost.js";
import { githubDiscussionsProvider } from "./github-discussions.js";
import { linkedinProvider } from "./linkedin.js";
import { mastodonProvider } from "./mastodon.js";
import { slackProvider } from "./slack.js";
import { telegramProvider } from "./telegram.js";
import { threadsProvider } from "./threads.js";
import { wordpressProvider } from "./wordpress.js";
import { xProvider } from "./x.js";
import { redactSecrets } from "../errors.js";

export const PROVIDERS: Record<PlatformId, SocialProvider> = {
  devto: devtoProvider,
  bluesky: blueskyProvider,
  mastodon: mastodonProvider,
  linkedin: linkedinProvider,
  threads: threadsProvider,
  discord: discordProvider,
  telegram: telegramProvider,
  slack: slackProvider,
  "github-discussions": githubDiscussionsProvider,
  wordpress: wordpressProvider,
  ghost: ghostProvider,
  x: xProvider,
};

export function listPlatforms(env: NodeJS.ProcessEnv = process.env): PlatformCapability[] {
  return Object.values(PROVIDERS).map((provider) => ({
    id: provider.id,
    name: provider.name,
    freeApi: provider.freeApi,
    maxChars: provider.maxChars,
    supportsTitle: provider.supportsTitle,
    configured: provider.isConfigured(env),
    requiredEnv: provider.requiredEnv,
    notes: provider.notes,
  }));
}

function missingEnv(provider: SocialProvider, env: NodeJS.ProcessEnv): string[] {
  return provider.requiredEnv.filter((name) => !env[name]?.trim());
}

function measure(provider: SocialProvider, rendered: string) {
  const charCount = provider.countText?.(rendered) ?? rendered.length;
  const byteCount = Buffer.byteLength(rendered, "utf8");
  const problems: string[] = [];
  if (charCount > provider.maxChars) {
    problems.push(
      `Exceeds ${provider.name} limit (${charCount}/${provider.maxChars} chars)`
    );
  }
  if (provider.maxBytes !== undefined && byteCount > provider.maxBytes) {
    problems.push(`Exceeds ${provider.name} size limit (${byteCount}/${provider.maxBytes} bytes)`);
  }
  return { charCount, problems };
}

export function previewPost(
  input: Omit<PublishInput, "dryRun">,
  env: NodeJS.ProcessEnv = process.env
): PlatformPreview[] {
  return [...new Set(input.platforms)].map((platformId) => {
    const provider = PROVIDERS[platformId];
    const renderedText = provider.formatText(input);
    const { charCount, problems } = measure(provider, renderedText);
    const missing = missingEnv(provider, env);
    const warnings: string[] = [];

    if (missing.length > 0) {
      warnings.push(`Missing env vars: ${missing.join(", ")}`);
    }
    warnings.push(...problems);
    if (!provider.freeApi) {
      warnings.push("Requires paid API credits on this platform.");
    }

    return {
      platform: platformId,
      configured: missing.length === 0,
      valid: problems.length === 0,
      charCount,
      maxChars: provider.maxChars,
      renderedText,
      warnings,
    };
  });
}

export async function publishPost(
  input: PublishInput,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<PlatformPublishResult[]> {
  const results: PlatformPublishResult[] = [];

  // A repeated platform ID must never post twice.
  for (const platformId of new Set(input.platforms)) {
    const provider = PROVIDERS[platformId];
    const { problems } = measure(provider, provider.formatText(input));
    const missing = missingEnv(provider, env);
    if (missing.length > 0) problems.unshift(`Missing env vars: ${missing.join(", ")}`);

    if (problems.length > 0) {
      results.push({
        platform: platformId,
        ok: false,
        dryRun: input.dryRun,
        error: problems.join("; "),
      });
      continue;
    }

    if (input.dryRun) {
      results.push({
        platform: platformId,
        ok: true,
        dryRun: true,
      });
      continue;
    }

    let outcome: PlatformPublishResult;
    try {
      outcome = await provider.publish(input, env, fetchImpl);
    } catch (err) {
      outcome = {
        platform: platformId,
        ok: false,
        dryRun: false,
        error: err instanceof Error ? err.message : "Publish failed",
      };
    }
    if (outcome.error) {
      outcome.error = redactSecrets(outcome.error, provider.requiredEnv, env);
    }
    results.push(outcome);
  }

  return results;
}
