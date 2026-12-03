/**
 * A lazy cache for one value that is slow to build and goes stale on a
 * signal — the studio's built site.
 *
 * Nothing is built until the first {@link LazyCache.get}. After that the
 * value is reused until {@link LazyCache.invalidate}. Requests that arrive
 * during one build share it. A build that throws keeps the last good value.
 *
 * The rule that matters: a build is fresh only for the state it started
 * from. When a change lands during a build, that build's result is not marked
 * fresh, and a request made after the change starts a new build instead of
 * joining the old one. Without this, a change during a build left the cache
 * "fresh" with the content from before the change.
 */

/** A value built on demand and rebuilt after it is invalidated. */
export interface LazyCache<T> {
  /** The current value: built now, shared with a build in flight, or cached. */
  get(): Promise<T>;
  /** Marks the value stale. The next {@link get} builds again. */
  invalidate(): void;
}

/** Creates a {@link LazyCache} over `build`. */
export function createLazyCache<T>(build: () => Promise<T>): LazyCache<T> {
  /** The last value that built, boxed so `undefined` can be a value. */
  let last: { readonly value: T } | undefined;
  let fresh = false;
  /** Counts invalidations: a build belongs to the generation it started in. */
  let generation = 0;
  let flight: { readonly generation: number; readonly promise: Promise<T> } | undefined;

  return {
    invalidate(): void {
      generation += 1;
      fresh = false;
    },
    get(): Promise<T> {
      if (fresh && last !== undefined) return Promise.resolve(last.value);
      if (flight !== undefined && flight.generation === generation) return flight.promise;
      const started = generation;
      const promise: Promise<T> = build()
        .then((value) => {
          if (started === generation) {
            last = { value };
            fresh = true;
          } else if (last === undefined) {
            last = { value }; // stale, but better than nothing if the next build fails
          }
          return value;
        })
        .catch((err: unknown) => {
          // Keep the last good value on a bad save; only fail with nothing built.
          if (last !== undefined) return last.value;
          throw err;
        })
        .finally(() => {
          if (flight?.promise === promise) flight = undefined;
        });
      flight = { generation: started, promise };
      return promise;
    },
  };
}
