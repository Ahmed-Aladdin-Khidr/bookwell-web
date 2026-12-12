import type { UsageEvent } from "@aladdin/bookwell-contract/client";
export type PollingPolicy = {
  screen: UsageEvent["screen"];
  initialAction: NonNullable<UsageEvent["action"]>;
  refreshAction: NonNullable<UsageEvent["action"]>;
  intervalMs: 15000 | 30000;
};
import {
  measureLoad,
  safeOutcome,
  startUsageAction,
} from "../analytics/actions";
export type PollingSnapshot<T> = {
  data: T | null;
  busy: boolean;
  failure: null | "error" | "stale" | "denied" | "unavailable";
};
/** Memory-only foreground polling. No route, identity or resource value reaches telemetry. */
export class ForegroundPoller<T> {
  private state: PollingSnapshot<T> = {
    data: null,
    busy: false,
    failure: null,
  };
  private controller: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sequence = 0;
  private failures = 0;
  private active = false;
  private stopped = false;
  private denied = false;
  private finish: ((outcome: "cancelled") => void) | undefined;
  constructor(
    private policy: PollingPolicy,
    private load: (signal: AbortSignal) => Promise<T>,
    private emit: (state: PollingSnapshot<T>) => void,
    private terminal: (data: T) => boolean = () => false,
    initialData: T | null = null,
  ) {
    this.state = {
      data: initialData,
      busy: false,
      failure: initialData ? "stale" : null,
    };
  }
  private publish(patch: Partial<PollingSnapshot<T>>) {
    this.state = { ...this.state, ...patch };
    this.emit(this.state);
  }
  private clearTimer() {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
  private visible = () => document.visibilityState !== "hidden";
  private visibility = () => {
    if (!this.active) return;
    if (!this.visible()) this.pause();
    else if (
      !this.denied &&
      !(this.state.data && this.terminal(this.state.data))
    )
      void this.next(
        this.state.data ? this.policy.refreshAction : this.policy.initialAction,
      );
  };
  start() {
    if (this.active) return;
    this.active = true;
    document.addEventListener("visibilitychange", this.visibility);
    if (this.visible()) void this.next(this.policy.initialAction);
    else this.publish({ busy: false });
  }
  refresh() {
    if (this.active && this.visible() && !this.denied && !this.state.busy) {
      this.stopped = false;
      void this.next(this.policy.refreshAction);
    }
  }
  refreshAfterChange() {
    if (!this.active || this.denied) return;
    this.pause();
    this.refresh();
  }
  blockAccess() {
    if (!this.active || this.denied) return;
    this.pause();
    this.denied = true;
    this.stopped = true;
    this.publish({ data: null, busy: false, failure: "denied" });
  }
  private pause() {
    this.clearTimer();
    this.sequence++;
    this.controller?.abort();
    this.finish?.("cancelled");
    this.controller = null;
    this.publish({
      busy: false,
      ...(this.state.data ? { failure: "stale" as const } : {}),
    });
  }
  private async next(action: NonNullable<UsageEvent["action"]>) {
    if (!this.active || !this.visible() || this.state.busy || this.denied)
      return;
    this.clearTimer();
    const sequence = ++this.sequence,
      controller = new AbortController();
    this.controller = controller;
    const finish = startUsageAction(this.policy.screen, action);
    this.finish = finish;
    this.publish({ busy: true });
    const current = () =>
      this.active && sequence === this.sequence && !controller.signal.aborted;
    try {
      const data = await measureLoad(
        this.policy.screen,
        () => this.load(controller.signal),
        controller.signal,
      );
      finish(controller.signal.aborted ? "cancelled" : "success");
      if (!current()) return;
      this.failures = 0;
      this.stopped = false;
      this.publish({ data, failure: null });
    } catch (error) {
      finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
      if (!current()) return;
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 401 || status === 403) {
        this.denied = true;
        this.stopped = true;
        this.publish({ data: null, failure: "denied" });
      } else if (status === 404) {
        this.stopped = true;
        this.publish({ data: null, failure: "unavailable" });
      } else {
        this.failures = Math.min(3, this.failures + 1);
        this.publish({ failure: this.state.data ? "stale" : "error" });
      }
    } finally {
      if (current()) {
        this.controller = null;
        this.finish = undefined;
        this.publish({ busy: false });
        if (
          this.visible() &&
          !this.stopped &&
          !(this.state.data && this.terminal(this.state.data))
        ) {
          this.timer = setTimeout(
            () => void this.next(this.policy.refreshAction),
            Math.min(120000, this.policy.intervalMs * 2 ** this.failures),
          );
        }
      }
    }
  }
  dispose() {
    if (!this.active) return;
    this.active = false;
    this.sequence++;
    this.clearTimer();
    document.removeEventListener("visibilitychange", this.visibility);
    this.controller?.abort();
    this.finish?.("cancelled");
    this.controller = null;
    this.state = { data: null, busy: false, failure: null };
  }
}
