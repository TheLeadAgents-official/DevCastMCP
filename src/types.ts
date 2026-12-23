import { z } from "zod";

export const PLATFORM_IDS = [
  "devto",
  "bluesky",
  "mastodon",
  "linkedin",
  "threads",
  "discord",
  "telegram",
  "slack",
  "github-discussions",
  "wordpress",
  "ghost",
  "x",
] as const;

export type PlatformId = (typeof PLATFORM_IDS)[number];

export const platformIdSchema = z.enum(PLATFORM_IDS);

export const publishInputSchema = z.object({
  platforms: z.array(platformIdSchema).min(1),
  text: z.string().trim().min(1).max(100_000),
  title: z.string().trim().min(1).max(200).optional(),
  url: z.string().url().optional(),
  canonicalUrl: z.string().url().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(4).optional(),
  published: z.boolean().optional(),
  dryRun: z.boolean().default(true),
});

export type PublishInput = z.infer<typeof publishInputSchema>;

export interface PlatformCapability {
  id: PlatformId;
  name: string;
  freeApi: boolean;
  maxChars: number;
  supportsTitle: boolean;
  configured: boolean;
  requiredEnv: readonly string[];
  notes: string;
}

export interface PlatformPublishRequest {
  text: string;
  title?: string;
  url?: string;
  canonicalUrl?: string;
  tags?: string[];
  published?: boolean;
}

export interface PlatformPreview {
  platform: PlatformId;
  configured: boolean;
  valid: boolean;
  charCount: number;
  maxChars: number;
  renderedText: string;
  warnings: string[];
}

export interface PlatformPublishResult {
  platform: PlatformId;
  ok: boolean;
  dryRun: boolean;
  id?: string;
  url?: string;
  error?: string;
}

export interface SocialProvider {
  readonly id: PlatformId;
  readonly name: string;
  readonly freeApi: boolean;
  readonly maxChars: number;
  /** Extra UTF-8 size limit, for platforms that have one besides maxChars. */
  readonly maxBytes?: number;
  readonly supportsTitle: boolean;
  readonly requiredEnv: readonly string[];
  readonly notes: string;
  isConfigured(env: NodeJS.ProcessEnv): boolean;
  formatText(req: PlatformPublishRequest): string;
  /** Counts text the way the platform does. Defaults to string length. */
  countText?(text: string): number;
  publish(
    req: PlatformPublishRequest,
    env: NodeJS.ProcessEnv,
    fetchImpl?: typeof fetch
  ): Promise<PlatformPublishResult>;
}
