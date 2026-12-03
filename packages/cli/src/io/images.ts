/**
 * Local images for a page that does not sit beside its source.
 *
 * A rendered page names each image by the path the author wrote (`pic.png`,
 * relative to the document). That path resolves only while the page is in the
 * document's folder. A preview in the temp folder, an export to another
 * folder, and every page Chromium loads from a string (PDF, diagram
 * snapshots, the review) have no such folder, so the images do not load.
 * {@link inlineLocalImages} puts each local image into the page as a `data:`
 * URI, which loads from anywhere.
 */

import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

/** `<img src="…">` as the renderers write it (cover logo, Markdown images, figures). */
const IMG_RE = /(<img\b[^>]*?\ssrc=")([^"]*)(")/g;

/** The image types a page can show, by file extension. No other file is read. */
const MIME: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

/**
 * The `data:` URI for one `src`, or `undefined` to leave the `src` as written:
 * a URL (`https:`, `data:`, `/abs`, `#id`), a file that is not an image, or a
 * file that cannot be read (the page then shows the alt text, as before).
 */
async function dataUri(src: string, baseDir: string): Promise<string | undefined> {
  const raw = src.replace(/&amp;/g, '&');
  if (raw === '' || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('/') || raw.startsWith('#')) {
    return undefined;
  }
  let path = raw.split(/[?#]/)[0] ?? raw;
  try {
    path = decodeURIComponent(path); // `my%20pic.png` names the file `my pic.png`
  } catch {
    /* not percent-encoded: the name is as written */
  }
  const mime = MIME[extname(path).toLowerCase()];
  if (mime === undefined) return undefined;
  try {
    return `data:${mime};base64,${(await readFile(resolve(baseDir, path))).toString('base64')}`;
  } catch {
    return undefined;
  }
}

/**
 * Replaces the `src` of every local image in `html` with a `data:` URI.
 *
 * @param html - A rendered page or slide deck.
 * @param baseDir - The folder the image paths are relative to: the folder of
 *   the source document.
 */
export async function inlineLocalImages(html: string, baseDir: string): Promise<string> {
  const uris = new Map<string, string | undefined>();
  for (const m of html.matchAll(IMG_RE)) {
    const src = m[2] ?? '';
    if (!uris.has(src)) uris.set(src, await dataUri(src, baseDir));
  }
  if (uris.size === 0) return html;
  return html.replace(IMG_RE, (whole, open: string, src: string, close: string) => {
    const uri = uris.get(src);
    return uri !== undefined ? `${open}${uri}${close}` : whole;
  });
}
