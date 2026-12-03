/**
 * The `chiltepin studio` file bridge — documents are `docs/*.md` on your disk.
 *
 * Typed fetch wrappers over the local JSON API. The server owns hashing: every
 * read/write returns the sha256 `hash` of the LF-normalised source, and the
 * client threads it back as `baseHash` on save so the server can detect
 * concurrent edits (409 + the current content).
 */

import type {
  DocListItem,
  DocPayload,
  SaveConflict,
  SaveResult,
  StudioBackend,
  StudioMeta,
} from './backend.js';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Fetches server meta (version, docs dir). */
function fetchMeta(): Promise<StudioMeta> {
  return getJson<StudioMeta>('/api/meta');
}

/** Fetches the doc list. */
function fetchDocs(): Promise<DocListItem[]> {
  return getJson<DocListItem[]>('/api/docs');
}

/** Fetches one doc's LF-normalised source + content hash. */
export function fetchDoc(slug: string): Promise<DocPayload> {
  return getJson<DocPayload>(`/api/doc/${encodeURIComponent(slug)}`);
}

/**
 * Reads a 409 body. The server refuses a save for two reasons and only one
 * of them carries content: a stale `baseHash` answers with the current hash
 * and source; a file that has left the disk answers with an `error` string
 * alone. The second must never be read as a conflict — its "current source"
 * would be `undefined`.
 */
function refusedSave(body: unknown): SaveResult {
  const b = (body !== null && typeof body === 'object' ? body : {}) as Partial<SaveConflict>;
  if (typeof b.currentHash === 'string' && typeof b.currentSource === 'string') {
    return { ok: false, conflict: { currentHash: b.currentHash, currentSource: b.currentSource } };
  }
  return { ok: false, missing: true };
}

/**
 * Saves a doc. `baseHash` is the hash of the source this edit started from —
 * omit it to create a new file. `force` overrides a stale `baseHash`.
 *
 * @returns `{ ok: true, hash }` on success; on 409, `{ ok: false, conflict }`
 *   when the server sends the content that won, or `{ ok: false, missing }`
 *   when it has none to send because the file is gone from disk.
 */
export async function saveDoc(
  slug: string,
  source: string,
  baseHash?: string,
  force = false,
): Promise<SaveResult> {
  const url = `/api/doc/${encodeURIComponent(slug)}${force ? '?force=1' : ''}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(baseHash !== undefined ? { source, baseHash } : { source }),
  });
  if (res.status === 409) return refusedSave(await res.json());
  if (!res.ok) throw new Error(`save ${slug} → HTTP ${res.status}`);
  const body = (await res.json()) as { hash: string; mtimeMs: number };
  return { ok: true, hash: body.hash, mtimeMs: body.mtimeMs };
}

/** The local-files backend, as used by `chiltepin studio`. */
export const fileBridge: StudioBackend = {
  kind: 'file-bridge',
  hasServer: true,
  fetchMeta,
  fetchDocs,
  fetchDoc,
  saveDoc,
};
