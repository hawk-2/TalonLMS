import { emptyState, readState, serializeState, type State } from "../records/index.ts";
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export type Subscriber = (state: State) => void;
/** Storage is injected by the browser; failures leave the in-memory state usable. */
export class Store {
  private state: State;
  private listeners = new Set<Subscriber>();
  persistenceError: unknown = null;
  constructor(
    private readonly storage?: StorageAdapter,
    private readonly key = "talon-state",
  ) {
    this.state = emptyState();
    try {
      const saved = storage?.getItem(key);
      if (saved != null) this.state = readState(JSON.parse(saved));
    } catch (error) {
      this.persistenceError = error;
    }
  }
  get(): State {
    return structuredClone(this.state);
  }
  set(state: State): void {
    this.state = readState(state);
    try {
      this.storage?.setItem(this.key, serializeState(this.state));
      this.persistenceError = null;
    } catch (error) {
      this.persistenceError = error;
    }
    for (const listener of this.listeners) listener(this.get());
  }
  update(change: (state: State) => State): void {
    this.set(change(this.get()));
  }
  subscribe(listener: Subscriber): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
