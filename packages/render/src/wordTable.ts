/**
 * A lookup table keyed by a word the author typed (a node `kind`, a cell's
 * text). It has no prototype, so `table['constructor']`, `table['toString']`
 * and `table['__proto__']` are `undefined`, like any other word the table
 * does not hold. On a plain object literal those keys return members of
 * `Object.prototype`, and the renderer then reads a function as its data.
 *
 * @param entries - The table's own entries.
 */
export function wordTable<T>(entries: Readonly<Record<string, T>>): Record<string, T> {
  return Object.assign(Object.create(null) as Record<string, T>, entries);
}
