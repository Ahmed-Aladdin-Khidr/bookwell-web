import { it, expect, vi } from "vitest";
import { safeOutcome, startUsageAction } from "./actions";
import { usage } from "./browser";
it("maps only known categories and never exposes provider error text", () => {
  expect(safeOutcome(new Error("name@example.invalid private"))).toBe(
    "unknown",
  );
  expect(safeOutcome({ response: { status: 403 }, message: "private" })).toBe(
    "permission",
  );
  expect(safeOutcome({ response: { status: 409 } })).toBe("conflict");
  expect(safeOutcome({ code: "auth/network-request-failed" })).toBe("network");
  expect(safeOutcome({ name: "AbortError" })).toBe("cancelled");
});
it("records one attempt and one terminal result even if a caller finishes twice", () => {
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  const finish = startUsageAction("profile", "save_profile");
  finish("success");
  finish("unknown");
  expect(track).toHaveBeenCalledTimes(2);
  expect(track.mock.calls[1]).toEqual([
    "action_success",
    "profile",
    {
      action: "save_profile",
      outcome: "success",
      duration: expect.any(Number),
    },
  ]);
  track.mockRestore();
});
it("a telemetry failure cannot break the product action", () => {
  const track = vi.spyOn(usage, "track").mockImplementation(() => {
    throw new Error("storage unavailable");
  });
  expect(() =>
    startUsageAction("profile", "save_profile")("success"),
  ).not.toThrow();
  track.mockRestore();
});
it("leaving an in-flight action records one abandonment and ignores a late completion", async () => {
  const { abandonUsageActions } = await import("./actions");
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  const finish = startUsageAction("profile", "save_profile");
  abandonUsageActions();
  finish("success");
  expect(track.mock.calls.map((call) => call[0])).toEqual([
    "action_attempt",
    "flow_abandon",
  ]);
  track.mockRestore();
});
it("load and mutation measurement preserve returned values and never label a deliberate abort as an app error", async () => {
  const { measureLoad, measureUsage } = await import("./actions"),
    track = vi.spyOn(usage, "track").mockImplementation(() => {}),
    controller = new AbortController();
  const result = { sensitive: "private-value" };
  expect(
    await measureUsage("profile", "save_profile", async () => result),
  ).toBe(result);
  controller.abort();
  expect(
    await measureLoad("profile", async () => result, controller.signal),
  ).toBe(result);
  expect(JSON.stringify(track.mock.calls)).not.toContain("private-value");
  expect(
    track.mock.calls.filter((call) => call[0] === "app_error"),
  ).toHaveLength(0);
  track.mockRestore();
});

it("opt-out and re-enable invalidate an earlier action and delayed load", async () => {
  const { measureLoad } = await import("./actions");
  const { setAnalyticsPreference } = await import("./browser");
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  setAnalyticsPreference(true);
  const finish = startUsageAction("profile", "save_profile");
  let resolve!: (value: string) => void;
  const loaded = measureLoad(
    "profile",
    () =>
      new Promise<string>((done) => {
        resolve = done;
      }),
  );
  setAnalyticsPreference(false);
  setAnalyticsPreference(true);
  finish("success");
  resolve("private result");
  expect(await loaded).toBe("private result");
  expect(track.mock.calls.map((call) => call[0])).toEqual(["action_attempt"]);
  track.mockRestore();
});
