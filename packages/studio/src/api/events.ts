/**
 * Server-sent events from `/__events`. Native `EventSource` auto-reconnects,
 * so the hook is a thin subscribe/parse layer; the handler is kept in a ref so
 * resubscribing never tears the socket down on re-render.
 */

import { useEffect, useRef } from 'react';

/** An event pushed by the studio server. */
export type ServerEvent =
  | { readonly type: 'fs'; readonly slug?: string; readonly hash?: string }
  | { readonly type: 'meta' };

/** Parses one SSE `data:` payload; returns `null` for anything malformed. */
function parseServerEvent(data: string): ServerEvent | null {
  try {
    const raw = JSON.parse(data) as { type?: unknown; slug?: unknown; hash?: unknown };
    if (raw.type === 'meta') return { type: 'meta' };
    if (raw.type === 'fs') {
      return {
        type: 'fs',
        ...(typeof raw.slug === 'string' ? { slug: raw.slug } : {}),
        ...(typeof raw.hash === 'string' ? { hash: raw.hash } : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Tells a stream's first connect from its reconnects: the returned function
 * answers `false` the first time it is called and `true` every time after.
 * `EventSource` fires the same `open` event for both, and only a reconnect
 * means events were missed while the stream was down.
 */
export function reconnectDetector(): () => boolean {
  let opened = false;
  return () => {
    const again = opened;
    opened = true;
    return again;
  };
}

/**
 * Subscribes to `/__events` for the lifetime of the component.
 *
 * @param onEvent - Called for every parsed server event.
 * @param onConnect - Called on every (re)connect of the stream — the moment
 *   to re-check server state that may have changed while disconnected (e.g.
 *   the studio version, for the stale-tab guard). `again` is false for the
 *   first connect and true for every reconnect: only a RE-connect means
 *   events were missed.
 * @param enabled - False when there is no server behind the documents (the
 *   hosted studio), where subscribing would retry a 404 forever.
 */
export function useServerEvents(
  onEvent: (ev: ServerEvent) => void,
  onConnect?: (again: boolean) => void,
  enabled = true,
): void {
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const connect = useRef(onConnect);
  connect.current = onConnect;
  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource('/__events');
    const again = reconnectDetector();
    es.onopen = () => connect.current?.(again());
    es.onmessage = (msg: MessageEvent<string>) => {
      const ev = parseServerEvent(msg.data);
      if (ev !== null) handler.current(ev);
    };
    return () => es.close();
  }, [enabled]);
}
