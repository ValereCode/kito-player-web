/**
 * Minimal synchronous store: one mutable state object, key-scoped subscriptions.
 * Listeners only run when one of the keys they watch actually changed (Object.is).
 */
export type Listener<S> = (state: Readonly<S>, changed: ReadonlySet<keyof S>) => void;

interface Subscription<S> {
  keys: ReadonlySet<keyof S> | null;
  fn: Listener<S>;
}

export class Store<S extends object> {
  readonly #state: S;
  readonly #subs = new Set<Subscription<S>>();

  constructor(initial: S) {
    this.#state = { ...initial };
  }

  get state(): Readonly<S> {
    return this.#state;
  }

  set(patch: Partial<S>): void {
    let changed: Set<keyof S> | null = null;
    for (const key in patch) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
      const value = patch[key] as S[typeof key];
      if (!Object.is(this.#state[key], value)) {
        this.#state[key] = value;
        (changed ??= new Set()).add(key);
      }
    }
    if (!changed) return;
    for (const sub of this.#subs) {
      if (!sub.keys) {
        sub.fn(this.#state, changed);
        continue;
      }
      for (const key of changed) {
        if (sub.keys.has(key)) {
          sub.fn(this.#state, changed);
          break;
        }
      }
    }
  }

  /** Subscribes to some keys (or to everything with `null`). Returns the unsubscribe function. */
  on(keys: readonly (keyof S)[] | null, fn: Listener<S>): () => void {
    const sub: Subscription<S> = { keys: keys ? new Set(keys) : null, fn };
    this.#subs.add(sub);
    return () => this.#subs.delete(sub);
  }
}
