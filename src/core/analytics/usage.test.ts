import { it, expect, vi, beforeEach, afterEach } from "vitest";
import validateBatch from "@aladdin/bookwell-contract/validators/usage-batch";
import {
  UsageCollector,
  type UsageDetails,
  type UsageEnvironment,
} from "./usage";
import type { UsageBatch } from "@aladdin/bookwell-contract/client";
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
function fixture() {
  let allowed = true,
    now = 100;
  const environment: UsageEnvironment = {
    allowed: () => allowed,
    language: () => "ar",
    device: () => "mobile",
    mode: () => "pwa",
  };
  const send = vi.fn(async (_batch: UsageBatch) => {});
  const usage = new UsageCollector(environment, send, () => now);
  return {
    usage,
    send,
    allow: (value: boolean) => {
      allowed = value;
    },
    advance: (value: number) => {
      now += value;
    },
  };
}
it("sends only validated categorical events with memory-only random session identity", async () => {
  const { usage, send } = fixture();
  usage.track("screen_view", "signin");
  usage.track("action_success", "signin", {
    action: "sign_in_email",
    duration: 12.5,
    outcome: "success",
    email: "private@example.invalid",
    url: "private-url",
    token: "private-token",
  } as UsageDetails);
  await usage.flush();
  const batch = send.mock.calls[0][0];
  expect(validateBatch(batch)).toBe(true);
  expect(batch.events).toHaveLength(2);
  expect(batch.events[0].session).toBe(batch.events[1].session);
  expect(batch.events[0].id).not.toBe(batch.events[1].id);
  expect(batch.events[1]).toMatchObject({
    duration: 13,
    language: "ar",
    platform: "web",
    device: "mobile",
    mode: "pwa",
  });
  expect(JSON.stringify(batch)).not.toMatch(
    /private@example|private-url|private-token|"email":|"token":|"url":/,
  );
});
it("honors opt-out both before collection and immediately before delivery", async () => {
  const { usage, send, allow } = fixture();
  usage.track("screen_view", "profile");
  allow(false);
  await usage.flush();
  usage.track("action_success", "profile", { action: "save_profile" });
  await vi.advanceTimersByTimeAsync(5000);
  expect(send).not.toHaveBeenCalled();
});
it("bounds durations, rejects unknown categories and rotates idle sessions", async () => {
  const { usage, send, advance } = fixture();
  usage.track("screen_view", "signin", { duration: -12 });
  await usage.flush();
  advance(30 * 60_000);
  usage.track("screen_view", "profile", { duration: 999_999 });
  usage.track("screen_view", "profile", {
    action: "private-entered-value",
  } as unknown as UsageDetails);
  await usage.flush();
  expect(send.mock.calls[0][0].events[0].duration).toBe(0);
  expect(send.mock.calls[1][0].events).toHaveLength(1);
  expect(send.mock.calls[1][0].events[0].duration).toBe(300000);
  expect(send.mock.calls[0][0].events[0].session).not.toBe(
    send.mock.calls[1][0].events[0].session,
  );
});
it("keeps at most one request and a20event memory buffer during slow delivery", async () => {
  const { usage, send } = fixture();
  let finish: (() => void) | undefined;
  send.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  for (let n = 0; n < 100; n++) usage.track("screen_view", "signin");
  expect(send).toHaveBeenCalledTimes(1);
  finish!();
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(2000);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls.every(([batch]) => batch.events.length === 20)).toBe(
    true,
  );
});
it("drops failed delivery without retries, logs or persistent storage", async () => {
  const { usage, send } = fixture();
  send.mockRejectedValueOnce(new Error("private provider details"));
  usage.track("screen_view", "signin");
  await usage.flush();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(send).toHaveBeenCalledTimes(1);
});
it("clear discards queued activity and rotates identity without touching product state", async () => {
  const { usage, send } = fixture();
  usage.track("screen_view", "signin");
  await usage.flush();
  usage.track("screen_view", "profile");
  usage.clear();
  await vi.advanceTimersByTimeAsync(5000);
  usage.track("screen_view", "signin");
  await usage.flush();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][0].events[0].session).not.toBe(
    send.mock.calls[1][0].events[0].session,
  );
});
