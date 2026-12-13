import validateBatch from "@aladdin/bookwell-contract/validators/usage-batch";
import type { UsageBatch, UsageEvent } from "@aladdin/bookwell-contract/client";
export type UsageDetails = Pick<UsageEvent, "action" | "step"> &
  Partial<Pick<UsageEvent, "outcome" | "duration">>;
export type UsageEnvironment = {
  allowed: () => boolean;
  language: () => UsageEvent["language"];
  device: () => UsageEvent["device"];
  mode: () => UsageEvent["mode"];
  campaign?: () => UsageEvent["campaign"];
  clearCampaign?: () => void;
};
/** Memory-only categorical telemetry; never receives an account or route identifier. */
export class UsageCollector {
  private events: UsageEvent[] = [];
  private privacyEpoch = 0;
  get epoch() {
    return this.privacyEpoch;
  }
  get allowed() {
    return this.environment.allowed();
  }
  private session = "";
  private inFlight = false;
  private lastEvent = 0;
  private pending: ReturnType<typeof setTimeout> | undefined;
  constructor(
    private environment: UsageEnvironment,
    private send: (batch: UsageBatch) => Promise<unknown>,
    private now: () => number = Date.now,
    private uuid: () => string = () => crypto.randomUUID(),
  ) {}
  track(
    event: UsageEvent["event"],
    screen: UsageEvent["screen"],
    details: UsageDetails = {},
  ) {
    if (!this.environment.allowed()) {
      this.clear();
      return;
    }
    const now = this.now();
    if (!this.session || now - this.lastEvent >= 30 * 60_000)
      this.session = this.uuid();
    const campaign = this.environment.campaign?.();
    const entry: UsageEvent = {
      id: this.uuid(),
      session: this.session,
      event,
      screen,
      outcome: details.outcome ?? "none",
      duration: Math.max(
        0,
        Math.min(300_000, Math.round(details.duration ?? 0)),
      ),
      platform: "web",
      device: this.environment.device(),
      language: this.environment.language(),
      mode: this.environment.mode(),
      ...(campaign ? { campaign } : {}),
      ...(details.action ? { action: details.action } : {}),
      ...(details.step !== undefined ? { step: details.step } : {}),
    };
    if (!validateBatch({ events: [entry] })) return;
    this.lastEvent = now;
    if (this.events.length < 20) this.events.push(entry);
    if (this.events.length >= 20) {
      void this.flush();
      return;
    }
    if (!this.pending)
      this.pending = setTimeout(() => {
        this.pending = undefined;
        void this.flush();
      }, 2000);
  }
  async flush() {
    if (this.inFlight) return;
    const events = this.events.splice(0, 20);
    this.cancelTimer();
    if (!events.length || !this.environment.allowed()) {
      if (!this.environment.allowed()) this.clear();
      return;
    }
    // Failed delivery is dropped rather than blocking the product or persisting private activity.
    this.inFlight = true;
    try {
      await this.send({ events });
    } catch {
      /* no raw errors, payload logging or persistent retry */
    } finally {
      this.inFlight = false;
      if (this.events.length && !this.pending)
        this.pending = setTimeout(() => {
          this.pending = undefined;
          void this.flush();
        }, 2000);
    }
  }
  clear() {
    this.environment.clearCampaign?.();
    this.privacyEpoch++;
    this.events = [];
    this.session = "";
    this.lastEvent = 0;
    this.cancelTimer();
  }
  private cancelTimer() {
    if (this.pending) clearTimeout(this.pending);
    this.pending = undefined;
  }
}
