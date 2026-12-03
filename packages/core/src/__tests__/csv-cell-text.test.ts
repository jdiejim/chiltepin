/**
 * CSV cells keep the text a number cannot print back (`import/csv.ts` ›
 * `toCell`). `1.10` became `1.1`, `2.0` became `2`, and a 20-digit id lost
 * its last digits to floating point. A table shows values to a reader, so a
 * cell turns into a number only when the number is the same text.
 */

import { describe, expect, it } from 'vitest';
import { csvToChart, csvToStatustable, csvToTable, suggestCsvImport } from '../import/csv.js';

describe('table cells', () => {
  it('keep a long id, a version and a price as written', () => {
    const res = csvToTable('id,version,price,qty\n12345678901234567890,1.10,2.50,4\n');
    expect(res.data?.rows).toEqual([['12345678901234567890', '1.10', '2.50', 4]]);
    expect(res.fence).toContain('["12345678901234567890", "1.10", "2.50", 4]');
  });

  it('keep trailing and leading zeros, and a negative zero', () => {
    expect(csvToTable('a\n2.0\n10.00\n007\n-0\n').data?.rows).toEqual([['2.0'], ['10.00'], ['007'], ['-0']]);
  });

  it('still turn a number that prints back the same into a number', () => {
    expect(csvToTable('a,b,c,d,e\n0,42,-3,0.5,1234.25\n').data?.rows).toEqual([[0, 42, -3, 0.5, 1234.25]]);
  });

  it('the largest safe integer is a number, the next digit is text', () => {
    expect(csvToTable('a\n9007199254740991\n90071992547409931\n').data?.rows).toEqual([[9007199254740991], ['90071992547409931']]);
  });

  it('statustable cells follow the same rule', () => {
    const res = csvToStatustable('task,estimate,status\nShip,1.50,done\nTest,2,todo\n');
    expect(res.data?.rows?.map((r) => r.cells)).toEqual([
      ['Ship', '1.50'],
      ['Test', 2],
    ]);
  });
});

describe('charts still read those cells as numbers', () => {
  it('a column of prices is a numeric series', () => {
    const res = csvToChart('month,revenue\nJan,10.50\nFeb,12.00\n');
    expect(res.data?.labels).toEqual(['Jan', 'Feb']);
    expect(res.data?.series?.[0]?.values).toEqual([10.5, 12]);
  });

  it('and the suggestion still sees a chartable shape', () => {
    expect(suggestCsvImport('month,revenue\nJan,10.50\nFeb,12.00\n').kind).toBe('chart');
  });
});
