import { it, expect, vi, afterEach } from "vitest";
import { ForegroundPoller } from "./foreground-poller";
const active = new Set<ForegroundPoller<number>>();
afterEach(() => {
  for (const poller of active) poller.dispose();
  active.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const policy = {
  screen: "notifications",
  initialAction: "view_notifications",
  refreshAction: "refresh_notifications",
  intervalMs: 30000,
} as const;
it("notification reads follow the contract30second cadence, while confirmed writes invalidate an older read", async () => {
  vi.useFakeTimers();
  let resolve!: (value: number) => void;
  const load = vi
      .fn<(_: AbortSignal) => Promise<number>>()
      .mockResolvedValueOnce(1)
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValue(3),
    values: number[] = [];
  const poller = new ForegroundPoller(policy, load, (state) => {
    if (state.data !== null) values.push(state.data);
  });
  active.add(poller);
  poller.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(29999);
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(load).toHaveBeenCalledTimes(2);
  poller.refreshAfterChange();
  await vi.advanceTimersByTimeAsync(0);
  expect(load).toHaveBeenCalledTimes(3);
  resolve(999);
  await vi.advanceTimersByTimeAsync(0);
  expect(values.at(-1)).toBe(3);
  expect(values).not.toContain(999);
});
it("blocking access aborts pending work and clears private data even if its response arrives late", async () => {
  vi.useFakeTimers();
  let resolve!: (value: number) => void;
  const values: (number | null)[] = [],
    load = vi
      .fn<(_: AbortSignal) => Promise<number>>()
      .mockResolvedValueOnce(1)
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
  const poller = new ForegroundPoller(policy, load, (state) =>
    values.push(state.data),
  );
  active.add(poller);
  poller.start();
  await vi.advanceTimersByTimeAsync(0);
  poller.refresh();
  poller.blockAccess();
  resolve(999);
  await vi.advanceTimersByTimeAsync(120000);
  expect(values.at(-1)).toBe(null);
  expect(values).not.toContain(999);
  expect(load).toHaveBeenCalledTimes(2);
});
