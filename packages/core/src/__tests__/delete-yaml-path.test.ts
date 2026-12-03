/**
 * `deleteYamlPath` on a path that is not there (`edit.ts`). The contract is
 * "a no-op". It held for a missing last key, but a missing or scalar step on
 * the way, or an empty body, threw a plain `Error` from the YAML library.
 */

import { describe, expect, it } from 'vitest';
import { deleteYamlPath } from '../edit.js';

describe('deleteYamlPath: a path that does not exist is a no-op', () => {
  it('a missing step on the way', () => {
    expect(deleteYamlPath('a: 1', ['b', 'c'])).toBe('a: 1');
    expect(deleteYamlPath('title: x\nendpoint:\n  method: GET', ['endpoint', 'status', 'code'])).toBe(
      'title: x\nendpoint:\n  method: GET',
    );
  });

  it('a step that is a scalar', () => {
    expect(deleteYamlPath('a: 1', ['a', 'b'])).toBe('a: 1');
    expect(deleteYamlPath('messages:\n  - A -> B', ['messages', 0, 'label'])).toBe('messages:\n  - A -> B');
  });

  it('an index past the end of a list', () => {
    expect(deleteYamlPath('rows:\n  - [1, 2]', ['rows', 5, 0])).toBe('rows:\n  - [1, 2]');
  });

  it('an empty body, a comment-only body and a scalar body', () => {
    expect(deleteYamlPath('', ['a'])).toBe('');
    expect(deleteYamlPath('# nothing yet', ['a', 'b'])).toBe('# nothing yet');
    expect(deleteYamlPath('just text', ['a'])).toBe('just text');
  });

  it('a missing last key, as before', () => {
    expect(deleteYamlPath('a: 1', ['b'])).toBe('a: 1');
  });
});

describe('deleteYamlPath: a path that exists is deleted, as before', () => {
  it('a key, a nested key and a list item', () => {
    expect(deleteYamlPath('a: 1\nb: 2', ['b'])).toBe('a: 1');
    expect(deleteYamlPath('endpoint:\n  method: GET\n  status: "200"', ['endpoint', 'status'])).toBe('endpoint:\n  method: GET');
    expect(deleteYamlPath('items:\n  - one\n  - two', ['items', 0])).toBe('items:\n  - two');
  });

  it('keeps the comments of the rest', () => {
    expect(deleteYamlPath('# head\na: 1 # keep\nb: 2', ['b'])).toBe('# head\na: 1 # keep');
  });
});
