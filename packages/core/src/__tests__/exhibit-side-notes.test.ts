/**
 * An exhibit matrix: a side note annotates the rows beside it. Notes that
 * span more rows than the matrix has annotate nothing, so the schema refuses
 * them and names the fix.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

function errorsOf(body: string): string[] {
  return validateDocument(parseDocument('```exhibit\n' + body + '\n```\n', 'x'), 'x.md')
    .filter((d) => d.level === 'error')
    .map((d) => d.message);
}

const matrix = (side: string): string =>
  `panels:\n  - rows:\n      - { label: A, cells: [one] }\n      - { label: B, cells: [two] }\n    side:\n      items:\n${side}`;

describe('exhibit: side notes must fit the rows they annotate', () => {
  it('accepts notes that span the rows, one each or one for both', () => {
    expect(errorsOf(matrix('        - { title: N1 }\n        - { title: N2 }'))).toEqual([]);
    expect(errorsOf(matrix('        - { title: Both, h: 2 }'))).toEqual([]);
    expect(errorsOf(matrix('        - { title: Only the first row }'))).toEqual([]);
  });

  it('refuses notes that span more rows than the matrix has', () => {
    const tooMany = errorsOf(matrix('        - { title: N1 }\n        - { title: N2 }\n        - { title: N3 }'));
    expect(tooMany).toHaveLength(1);
    expect(tooMany[0]).toContain('the side notes span 3 rows, but the matrix has 2');
    expect(errorsOf(matrix('        - { title: Tall, h: 3 }')).join()).toContain('span 3 rows');
  });
});
