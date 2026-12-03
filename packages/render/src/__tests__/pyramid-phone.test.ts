/**
 * A pyramid on a phone. The SVG shrinks to its 0.62 floor there and set the
 * 10px desc at about 6px, so the frame also carries the levels as HTML bands
 * and the stylesheet shows those under 640px: the same ramp, text at full size.
 */

import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { renderPyramid } from '../blocks/pyramid.js';
import { houseCss } from '../css.js';

const SEVEN = {
  levels: Array.from({ length: 7 }, (_, i) => ({ label: `Level ${i + 1}`, desc: `What level ${i + 1} holds, in a few words` })),
};

describe('pyramid on a phone', () => {
  it('carries every level as an HTML band, narrowest at the apex', () => {
    const root = parse(renderPyramid(SEVEN));
    const rows = root.querySelectorAll('.pyr-rows > .pyr-row');
    expect(rows).toHaveLength(7);
    expect(rows[0]?.getAttribute('style')).toContain('--w:58%');
    expect(rows[6]?.getAttribute('style')).toContain('--w:100%');
    expect(rows[3]?.querySelector('.pyr-row-desc')?.text).toBe('What level 4 holds, in a few words');
  });

  it('shows the bands, and hides the drawing, only under 640px', () => {
    expect(houseCss).toContain('.docskin .pyr-rows{display:none;');
    expect(houseCss).toContain('@media(max-width:640px){.docskin .diagram:has(.pyr-rows)>.diagram-stage{display:none;}.docskin .pyr-rows{display:flex;}}');
  });

  it('a pyramid with no levels draws no bands', () => {
    expect(renderPyramid({ levels: [] })).not.toContain('pyr-rows');
  });
});
