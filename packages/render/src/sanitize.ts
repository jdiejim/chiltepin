/**
 * Output-safety helpers.
 *
 * Chiltepin documents are normally authored by trusted hands, but rendered output
 * is also shown in untrusted contexts — any hosted preview renders whatever a
 * visitor pastes, and shared renders travel beyond their authors. So the
 * renderer treats author-supplied values (colours, link hrefs, prose HTML) as
 * untrusted and neutralises anything that could break out of its target context.
 *
 * These functions are pure and allocation-light; they run on every render.
 */

/**
 * Matches a safe CSS colour value: hex (`#rgb`/`#rgba`/`#rrggbb`/`#rrggbbaa`),
 * `rgb()/rgba()`, `hsl()/hsla()`, or a bare CSS named colour. Anything with a
 * quote, semicolon, angle bracket, or `url(` is rejected — those are the
 * shapes an attacker uses to break out of a `fill="…"` or `style="…"` context.
 */
const SAFE_COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|rgba?\([\d.,\s%]+\)|hsla?\([\d.,\s%]+\)|[a-zA-Z]{1,24})$/;

/**
 * Returns `value` if it is a safe CSS colour, otherwise `fallback`.
 *
 * Use this for any author-supplied colour that gets interpolated into an SVG
 * attribute (`fill`, `stroke`) or a `style` declaration.
 *
 * @param value - The candidate colour (any author string, or undefined).
 * @param fallback - The colour to use when `value` is missing or unsafe.
 */
export function safeColor(value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

/** URL schemes that can execute script or smuggle markup. */
const DANGEROUS_URL_RE = /^(javascript|data|vbscript):/i;

/** The named character references that can spell part of a scheme, or hide inside one. */
const NAMED_REFS: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  colon: ':',
  Tab: '\t',
  NewLine: '\n',
};

/** One code point as text; an invalid one (0, a surrogate, past U+10FFFF) is the replacement character. */
function codePoint(n: number): string {
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd';
}

/**
 * Decodes the character references a browser decodes inside an attribute
 * value: every numeric one (`&#106;`, `&#x6a;`, with or without the `;`) and
 * the named ones in {@link NAMED_REFS}. Any other `&name;` stays as written.
 *
 * @param text - The text as the author wrote it.
 */
export function decodeCharRefs(text: string): string {
  return text.replace(
    /&(?:#[xX]([0-9a-fA-F]{1,8});?|#(\d{1,8});?|([A-Za-z]+);)/g,
    (ref: string, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
      if (hex !== undefined) return codePoint(parseInt(hex, 16));
      if (dec !== undefined) return codePoint(parseInt(dec, 10));
      return name !== undefined && Object.hasOwn(NAMED_REFS, name) ? (NAMED_REFS[name] ?? ref) : ref;
    },
  );
}

/**
 * Returns `url` if its scheme is safe to put in an `href`/`src`, otherwise `#`.
 *
 * Relative URLs, fragments (`#id`), and the usual web schemes pass through;
 * `javascript:`, `data:`, and `vbscript:` are rejected. The test reads the
 * URL the way a browser does: character references decoded
 * (`&#106;avascript:`), then tabs, line breaks, spaces and control
 * characters dropped (`java<tab>script:`), so no spelling of a scheme hides
 * it. The caller still escapes the result for its attribute.
 *
 * @param url - The candidate URL.
 */
export function safeUrl(url: string): string {
  return DANGEROUS_URL_RE.test(withoutControls(decodeCharRefs(url))) ? '#' : url;
}

/** Drops what a URL parser drops or skips before a scheme: spaces, tabs, line breaks and control characters. */
function withoutControls(text: string): string {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c > 0x20 && (c < 0x7f || c > 0x9f)) out += ch;
  }
  return out;
}
