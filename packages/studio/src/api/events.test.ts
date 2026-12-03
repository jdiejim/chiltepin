/**
 * The event stream's reconnect detection: the first `open` is a connect,
 * every later one is a reconnect — the moment to look at the disk again.
 */

import { describe, expect, it } from 'vitest';
import { reconnectDetector } from './events.js';

describe('reconnectDetector', () => {
  it('answers false for the first open and true for every one after', () => {
    const again = reconnectDetector();
    expect(again()).toBe(false);
    expect(again()).toBe(true);
    expect(again()).toBe(true);
  });

  it('each stream keeps its own count', () => {
    const first = reconnectDetector();
    first();
    expect(reconnectDetector()()).toBe(false);
  });
});
