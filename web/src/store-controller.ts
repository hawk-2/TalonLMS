import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { FocusStore } from "./focus-store.ts";

export class StoreController implements ReactiveController {
  private store: FocusStore | null = null;
  private readonly changed = () => this.host.requestUpdate();
  constructor(privateHost: ReactiveControllerHost) {
    this.host = privateHost;
    this.host.addController(this);
  }
  private host: ReactiveControllerHost;
  setStore(store: FocusStore | null) {
    this.store?.removeEventListener("change", this.changed);
    this.store = store;
    this.store?.addEventListener("change", this.changed);
    this.host.requestUpdate();
  }
  hostDisconnected() {
    this.store?.removeEventListener("change", this.changed);
  }
  hostConnected() {
    this.store?.addEventListener("change", this.changed);
  }
}
