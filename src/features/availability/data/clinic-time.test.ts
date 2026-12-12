import { describe, it, expect } from "vitest";
import { resolveClinicTime } from "./clinic-time";
import { formatSlotTime } from "../presentation/format-slot";
describe("clinic-local scheduling", () => {
  it("uses the clinic zone rather than the browser zone", () => {
    expect(resolveClinicTime("2025-01-15T09:00", "Africa/Cairo")).toEqual({
      kind: "unique",
      startsAt: Date.UTC(2025, 0, 15, 7),
    });
    expect(resolveClinicTime("2025-01-15T09:00", "Asia/Riyadh")).toEqual({
      kind: "unique",
      startsAt: Date.UTC(2025, 0, 15, 6),
    });
  });
  it("rejects clock times that do not exist during a daylight-saving transition", () => {
    expect(resolveClinicTime("2025-03-09T02:30", "America/New_York")).toEqual({
      kind: "invalid",
    });
  });
  it("requires a deliberate choice for a repeated clock time and preserves both real instants", () => {
    expect(resolveClinicTime("2025-11-02T01:30", "America/New_York")).toEqual({
      kind: "ambiguous",
      earlier: Date.UTC(2025, 10, 2, 5, 30),
      later: Date.UTC(2025, 10, 2, 6, 30),
      earlierOffset: "-04:00",
      laterOffset: "-05:00",
    });
  });
  it("rejects malformed dates, invalid calendars and unknown zones", () => {
    for (const value of [
      "2025-02-30T09:00",
      "2025-01-01T25:00",
      "2025-01-01T09:00Z",
      "private",
      "",
    ])
      expect(resolveClinicTime(value, "UTC").kind).toBe("invalid");
    expect(resolveClinicTime("2025-01-01T09:00", "Unknown/Zone").kind).toBe(
      "invalid",
    );
  });
  it("displays distinct repeated instants with their offsets and labels a UTC fallback explicitly", () => {
    const early = formatSlotTime(
      Date.UTC(2025, 10, 2, 5, 30),
      "America/New_York",
      "en",
    );
    const late = formatSlotTime(
      Date.UTC(2025, 10, 2, 6, 30),
      "America/New_York",
      "en",
    );
    expect(early).not.toBe(late);
    expect(early).toContain("GMT-4");
    expect(late).toContain("GMT-5");
    expect(
      formatSlotTime(Date.UTC(2025, 0, 15, 7), "Unknown/Zone", "ar"),
    ).toContain("UTC");
  });
});
