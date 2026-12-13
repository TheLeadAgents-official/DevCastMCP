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

export function previewPost(
  input: Omit<PublishInput, "dryRun">,
  env: NodeJS.ProcessEnv = process.env
): PlatformPreview[] {
  return input.platforms.map((platformId) => {
    const provider = PROVIDERS[platformId];
    const renderedText = provider.formatText(input);
    const charCount = renderedText.length;
    const configured = provider.isConfigured(env);
    const warnings: string[] = [];

    if (!configured) {
      warnings.push(`Missing env vars: ${provider.requiredEnv.join(", ")}`);
    }
    if (charCount > provider.maxChars) {
      warnings.push(`Exceeds ${provider.name} limit (${charCount}/${provider.maxChars} chars)`);
    }
    if (!provider.freeApi) {
      warnings.push("Requires paid API credits on this platform.");
    }

    return {
      platform: platformId,
      configured,
      valid: charCount <= provider.maxChars,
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

  for (const platformId of input.platforms) {
    const provider = PROVIDERS[platformId];
    const rendered = provider.formatText(input);

    if (rendered.length > provider.maxChars) {
      results.push({
        platform: platformId,
        ok: false,
        dryRun: input.dryRun,
        error: `Content exceeds ${provider.maxChars} character limit (${rendered.length} chars).`,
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

    try {
      const outcome = await provider.publish(input, env, fetchImpl);
      results.push(outcome);
    } catch (err) {
      results.push({
        platform: platformId,
        ok: false,
        dryRun: false,
        error: err instanceof Error ? err.message : "Publish failed",
      });
    }
  }

  return results;
}
