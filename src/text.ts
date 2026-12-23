import { Marked } from "marked";

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

export interface UrlMatch {
  start: number;
  end: number;
  url: string;
}

/** Finds http(s) URLs, leaving out sentence punctuation that follows them. */
export function findUrls(text: string): UrlMatch[] {
  const matches: UrlMatch[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    const raw = match[0];
    // Counted once and updated below, so a long run of punctuation stays fast.
    let extraClosing = raw.split(")").length - raw.split("(").length;
    let length = raw.length;
    for (; length > 0; length--) {
      const last = raw.charAt(length - 1);
      if (last === ")" && extraClosing > 0) extraClosing--;
      else if (!/[.,;:!?'*\]}]/.test(last)) break;
    }
    const url = raw.slice(0, length);
    if (URL.canParse(url)) {
      matches.push({ start: match.index, end: match.index + url.length, url });
    }
  }
  return matches;
}

/** Splits text into its URLs (counted by the caller) and everything else. */
function withoutUrls(text: string): { rest: string; urlCount: number } {
  const urls = findUrls(text);
  let rest = "";
  let cursor = 0;
  for (const { start, end } of urls) {
    // A space keeps the neighbours from merging into one grapheme or word.
    rest += `${text.slice(cursor, start)} `;
    cursor = end;
  }
  return { rest: rest + text.slice(cursor), urlCount: urls.length };
}

export function countGraphemes(text: string): number {
  let count = 0;
  for (const _ of graphemes.segment(text)) count++;
  return count;
}

const SHORTENED_URL_LENGTH = 23;

/** Mastodon: graphemes, links count as 23, remote mentions count without their domain. */
export function countMastodon(text: string): number {
  const { rest, urlCount } = withoutUrls(text);
  const localMentions = rest.replace(/(^|[^\w/])(@\w+)@[\w.-]+\w/g, "$1$2");
  return countGraphemes(localMentions) + urlCount * (SHORTENED_URL_LENGTH - 1);
}

// X also shortens links written without a scheme. Its full TLD list is large, so only
// common ones are covered here.
const BARE_DOMAIN =
  /(?<![\w@./#$-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|org|net|dev|io|ai|app|co|me|sh|so|xyz|tech|cloud|info|edu|gov|uk|in|eu|de|fr|us)(?![\w@-]|\.\w)(?:\/[^\s<>"]*[\w/])?/gi;

const RGI_EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v");

// Ranges with weight 1 in twitter-text's v3 config. Everything else weighs 2.
function xCodePointWeight(codePoint: number): number {
  const light =
    codePoint <= 4351 ||
    (codePoint >= 8192 && codePoint <= 8205) ||
    (codePoint >= 8208 && codePoint <= 8223) ||
    (codePoint >= 8242 && codePoint <= 8247);
  return light ? 1 : 2;
}

/** X: weighted characters, links count as 23, every emoji counts as 2. */
export function countX(text: string): number {
  const { rest, urlCount } = withoutUrls(text.normalize("NFC"));
  let total = urlCount * (SHORTENED_URL_LENGTH - 1);
  const plain = rest.replace(BARE_DOMAIN, () => {
    total += SHORTENED_URL_LENGTH - 1;
    return " ";
  });
  for (const { segment } of graphemes.segment(plain)) {
    if (RGI_EMOJI.test(segment)) {
      total += 2;
      continue;
    }
    for (const char of segment) total += xCodePointWeight(char.codePointAt(0) ?? 0);
  }
  return total;
}

const escapeLittleText = (text: string): string => text.replace(/[\\|{}@[\]()<>#*_~]/g, "\\$&");

// Deliberate LinkedIn mentions, and hashtags that contain at least one letter.
const LINKEDIN_MARKUP =
  /@\[([^\]\n]{1,300})\]\((urn:li:(?:person|organization):[\w-]+)\)|(?<=^|[\s(])#(?=[\p{N}_]*\p{L})([\p{L}\p{M}\p{N}_]+)/gu;

/**
 * Escapes text for LinkedIn's "little text format", where unescaped reserved characters
 * are read as markup. Hashtags and explicit @[Name](urn:li:...) mentions keep working.
 */
export function toLinkedInLittleText(text: string): string {
  let out = "";
  let cursor = 0;
  for (const match of text.matchAll(LINKEDIN_MARKUP)) {
    const [whole, mentionName, mentionUrn, hashtag] = match;
    out += escapeLittleText(text.slice(cursor, match.index));
    out += hashtag
      ? `{hashtag|\\#|${escapeLittleText(hashtag)}}`
      : `@[${escapeLittleText(mentionName ?? "")}](${mentionUrn})`;
    cursor = match.index + whole.length;
  }
  return out + escapeLittleText(text.slice(cursor));
}

const markdown = new Marked({
  gfm: true,
  walkTokens(token) {
    // WordPress turns newlines inside a paragraph into <br>, which Markdown does not.
    if (token.type === "text" && !("tokens" in token && token.tokens)) {
      token.text = token.text.replace(/\n/g, " ");
    }
  },
});

export function markdownToHtml(source: string): string {
  return markdown.parse(source, { async: false }).trim();
}
