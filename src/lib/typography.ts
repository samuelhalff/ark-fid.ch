// Minimal typography helpers to avoid awkward line breaks across locales

/** U+202F, narrow no-break space: French spacing before ; : ? ! and inside « ». */
export const NNBSP = " ";

// Code spans and fenced blocks are left untouched.
const CODE = /(```[\s\S]*?```|`[^`\n]*`)/;

/**
 * French punctuation spacing: the space typed before ; : ? ! » (or after «)
 * becomes a narrow no-break space, so the sign never starts a line. Only an
 * existing space is replaced, never added: URLs (https://, ?q=), times
 * (12:30), ratios (1:2) and markdown images (![) have none and stay as they
 * are. Language-agnostic in effect (other locales never put a space there),
 * applied to French text by the translation loaders (fillOfferTokens).
 */
export function frenchSpacing(input: string): string {
  if (!input || !/[;:?!«»]/.test(input)) return input;
  return input
    .split(CODE)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(/(\S)[  ]+([;:?»]|!(?!\[))/g, `$1${NNBSP}$2`)
            .replace(/«[  ]+/g, `«${NNBSP}`),
    )
    .join("");
}

// Insert non‑breaking spaces around dashes when surrounded by spaces
export function fixDashSpacing(input: string): string {
  if (!input) return input;
  return input.replace(/ ([–—\-]) /g, (_m, dash: string) => ` ${dash} `);
}

// Longest pair of words joined against a widow. Longer pairs ("Suisse romande") no longer
// fit one line of a large mobile title, and the browser then cut a word in the middle
// ("romand/e"): such pairs are left free to wrap.
export const MAX_WIDOW_PAIR_LENGTH = 12;

// Prevent widows: join the last two words with a non‑breaking space.
// Words are split on ordinary spaces only, so the no-break spaces already in
// the text (U+00A0, U+202F) survive.
export function preventWidow(input: string): string {
  if (!input) return input;
  const parts = input.trim().split(/[ \t\n\r]+/);
  if (parts.length < 3) return input; // leave short titles alone
  const last = parts.pop() as string;
  const before = parts.pop() as string;
  if (before.length + 1 + last.length > MAX_WIDOW_PAIR_LENGTH) return input;
  return `${parts.join(" ")} ${before}\u00A0${last}`;
}

export function tidyTitle(input: string): string {
  return preventWidow(fixDashSpacing(frenchSpacing(input)));
}

// Split a title on an en/em dash or hyphen surrounded by spaces.
// Returns the main title and a potential subtitle (without the dash).
export function splitTitle(input: string): { title: string; subtitle?: string } {
  if (!input) return { title: input };
  const match = input.match(/^(.*?)\s([–—\-])\s(.*)$/);
  if (!match) return { title: input };
  const [, left,, right] = match;
  return { title: left.trim(), subtitle: right.trim() };
}
