# Changelog

## 0.2.0

### Changed

- A dry run now returns `ok: false` with the missing variable names when a platform is not configured. It used to return `ok: true`.
- Missing env var messages name only the variables that are missing.
- WordPress posts are converted from Markdown to HTML. This adds the `marked` package, which has no dependencies of its own.
- Discord posts can no longer ping `@everyone` or `@here`. User and role mentions still work.

### Fixed

- LinkedIn: reserved characters such as `( ) @ _ *` are escaped. Hashtags and `@[Name](urn:li:...)` mentions keep working.
- Bluesky: links and hashtags are now clickable.
- X, Bluesky and Mastodon: length is counted by each platform's own rules, so valid posts are no longer blocked and overlong X posts are caught.
- Failed posts include the platform's own reason, with credentials removed, instead of only the HTTP status.
- Listing the same platform twice posts once.

## 0.1.1

- Added MCP tool annotations and parameter descriptions.
- Updated zod and esbuild, and changed how the Ghost signing key is created.

## 0.1.0

- First release.
