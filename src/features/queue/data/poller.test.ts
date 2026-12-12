import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { QueuePoller, type QueueSnapshot } from "./poller";
import { usage } from "../../../core/analytics/browser";
import { setAnalyticsPreference } from "../../../core/analytics/browser";
const live = new Set<QueuePoller<unknown>>();
beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
});
afterEach(() => {
  for (const poller of live) poller.dispose();
  live.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "visibilityState");
});
function poller<T>(
  load: (signal: AbortSignal) => Promise<T>,
  terminal: (value: T) => boolean = () => false,
) {
  const values: QueueSnapshot<T>[] = [],
    instance = new QueuePoller(load, (value) => values.push(value), terminal);
  live.add(instance as QueuePoller<unknown>);
  instance.start();
  return { instance, values, last: () => values.at(-1)! };
}
function visible(value: "hidden" | "visible") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}
it("polls foreground every15seconds without overlaps, aborts hidden work and refreshes on return", async () => {
  let release!: (value: number) => void, signal: AbortSignal | undefined;
  const load = vi.fn(async (value: AbortSignal) => {
    signal = value;
    return new Promise<number>((resolve) => (release = resolve));
  });
  const p = poller(load);
  await vi.advanceTimersByTimeAsync(0);
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(30000);
  expect(load).toHaveBeenCalledTimes(1);
  visible("hidden");
  expect(signal?.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(60000);
  expect(load).toHaveBeenCalledTimes(1);
  release(99);
  await vi.advanceTimersByTimeAsync(0);
  expect(p.last().data).toBe(null);
  visible("visible");
  expect(load).toHaveBeenCalledTimes(2);
  release(1);
  await vi.advanceTimersByTimeAsync(0);
  expect(p.last().data).toBe(1);
  await vi.advanceTimersByTimeAsync(14999);
  expect(load).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(load).toHaveBeenCalledTimes(3);
});
it("keeps confirmed data labelled stale during bounded backoff and resets after recovery", async () => {
  const load = vi
    .fn()
    .mockResolvedValueOnce(1)
    .mockRejectedValueOnce({ response: { status: 503 } })
    .mockResolvedValueOnce(2);
  const p = poller<number>(load);
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(15000);
  expect(p.last().data).toBe(1);
  expect(p.last().failure).toBe("stale");
  await vi.advanceTimersByTimeAsync(29999);
  expect(load).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(p.last().data).toBe(2);
  expect(p.last().failure).toBe(null);
  await vi.advanceTimersByTimeAsync(15000);
  expect(load).toHaveBeenCalledTimes(4);
});
it("permission loss clears private results and stops automatic/manual reads", async () => {
  const load = vi
      .fn()
      .mockResolvedValueOnce({ private: "PRIVATE" })
      .mockRejectedValueOnce({ response: { status: 403 } }),
    p = poller(load);
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(15000);
  expect(p.last().data).toBe(null);
  expect(p.last().failure).toBe("denied");
  p.instance.refresh();
  visible("hidden");
  visible("visible");
  await vi.advanceTimersByTimeAsync(240000);
  expect(load).toHaveBeenCalledTimes(2);
});
it("unavailable resources clear data, stop polling and allow a deliberate retry", async () => {
  const load = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 404 } })
      .mockResolvedValueOnce(2),
    p = poller<number>(load);
  await vi.advanceTimersByTimeAsync(0);
  expect(p.last().failure).toBe("unavailable");
  await vi.advanceTimersByTimeAsync(90000);
  expect(load).toHaveBeenCalledTimes(1);
  p.instance.refresh();
  await vi.advanceTimersByTimeAsync(0);
  expect(p.last().data).toBe(2);
  expect(p.last().failure).toBe(null);
});
it("terminal visit states stop automatic polling and disposal prevents late results", async () => {
  const load = vi.fn(async () => ({ status: "completed" })),
    p = poller(load, (data) => data.status === "completed");
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(240000);
  expect(load).toHaveBeenCalledTimes(1);
  let release!: (value: string) => void;
  const late = poller(
    () => new Promise<string>((resolve) => (release = resolve)),
  );
  const before = late.values.length;
  late.instance.dispose();
  release("PRIVATE");
  await vi.advanceTimersByTimeAsync(0);
  expect(late.values).toHaveLength(before);
});
it("events stay categorical and opt-out suppresses a pending outcome without blocking data", async () => {
  Object.defineProperty(window, "doNotTrack", {
    configurable: true,
    value: "0",
  });
  setAnalyticsPreference(true);
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  let release!: (value: { name: string }) => void;
  const p = poller(
    () => new Promise<{ name: string }>((resolve) => (release = resolve)),
  );
  await vi.advanceTimersByTimeAsync(0);
  setAnalyticsPreference(false);
  const before = track.mock.calls.length;
  release({ name: "PRIVATE patient" });
  await vi.advanceTimersByTimeAsync(0);
  expect(p.last().data).toEqual({ name: "PRIVATE patient" });
  expect(track.mock.calls).toHaveLength(before);
  expect(JSON.stringify(track.mock.calls)).not.toContain("PRIVATE");
});
