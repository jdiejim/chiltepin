/**
 * Renders a `figure` block — an image with an optional caption, framed as a
 * bordered card. The `src` URL is sanitised (`safeUrl`), and `width` (a
 * number, px) caps the image via an inline `max-width`.
 *
 * `callouts` put numbered badges on the image and a key beside it (or below
 * it, `key: below`). Each badge sits at its point in percent of the image, in
 * a box that holds the image at its drawn size, so a badge stays on its part
 * at every width. The badge and its key line come from the same list item,
 * so their numbers cannot drift. On a narrow card (a container query) the
 * key moves under the image. The badges on the image are hidden from screen
 * readers: the key reads each number with its words, and `alt` describes the
 * image.
 */

import type { BlockDataMap } from 'chiltepin-core';
import { escapeHtml } from '../escape.js';
import { bl, bp } from '../paths.js';
import { safeUrl } from '../sanitize.js';

type FigureData = BlockDataMap['figure'];

/** A percentage for an inline style, rounded to a tenth. */
function pct(v: number): string {
  return `${String(Math.round(Math.max(0, Math.min(100, v)) * 10) / 10)}%`;
}

export function renderFigure(data: FigureData): string {
  const width =
    data.width !== undefined && Number.isFinite(data.width) && data.width > 0
      ? ` style="max-width:${Math.round(data.width)}px"`
      : '';
  const alt = data.alt ?? data.caption ?? '';
  const caption =
    data.caption !== undefined
      ? `<figcaption class="fig-cap"${bp('caption')}>${escapeHtml(data.caption)}</figcaption>`
      : '';
  const img = (style: string): string => `<img class="fig-img" src="${escapeHtml(safeUrl(data.src))}" alt="${escapeHtml(alt)}"${style}>`;
  const callouts = data.callouts ?? [];
  if (callouts.length === 0) return `<figure class="fig">` + img(width) + caption + `</figure>`;

  const badges = callouts
    .map(
      (c, i) =>
        `<span class="fig-badge fig-pin" style="left:${pct(c.x)};top:${pct(c.y)}" aria-hidden="true"${bp(`callouts.${i}`)}>${i + 1}</span>`,
    )
    .join('');
  const key = callouts
    .map(
      (c, i) =>
        `<li class="fig-key-item"${bp(`callouts.${i}`)}><span class="fig-badge">${i + 1}</span>` +
        `<span class="fig-key-text"><span class="fig-key-title"${bp(`callouts.${i}.title`)}>${escapeHtml(c.title)}</span>` +
        (c.body !== undefined ? `<span class="fig-key-body"${bp(`callouts.${i}.body`)}>${escapeHtml(c.body)}</span>` : '') +
        `</span></li>`,
    )
    .join('');
  const place = data.key === 'below' ? ' fig-key-below' : '';
  return (
    `<figure class="fig fig-callouts${place}">` +
    `<div class="fig-body">` +
    `<div class="fig-shot"${width}>${img('')}${badges}</div>` +
    `<ol class="fig-key"${bl('callouts')}>${key}</ol>` +
    `</div>` +
    caption +
    `</figure>`
  );
}
