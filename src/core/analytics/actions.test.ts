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
