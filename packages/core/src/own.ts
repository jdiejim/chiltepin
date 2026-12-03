/**
 * Own-key lookup for the tables an author's word indexes.
 *
 * `table[word]` on a plain object also finds what every object inherits:
 * `constructor`, `toString`, `__proto__`. A doc that says
 * `block: { type: constructor }` then gets a function where the code expects
 * a schema. Every lookup by a word from a document, a spec or a CSV goes
 * through {@link own}.
 */

/** The value `table` holds under its OWN key `key`, or `undefined`. */
export function own<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}
