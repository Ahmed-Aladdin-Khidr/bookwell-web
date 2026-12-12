import { it, expect } from "vitest";
import { clinicDayRange, clinicToday } from "./clinic-day";
it("uses actual clinic-local day boundaries rather than a browser/server UTC day", () => {
  const range = clinicDayRange("2026-12-13", "Africa/Cairo");
  expect(new Date(range.from).toISOString()).toBe("2026-12-12T22:00:00.000Z");
  expect(new Date(range.until).toISOString()).toBe("2026-12-13T22:00:00.000Z");
  expect(clinicToday("Africa/Cairo", Date.parse("2026-12-12T23:00:00Z"))).toBe(
    "2026-12-13",
  );
});
it("allows 23/25 hour daylight-saving days without shifting the selected local date", () => {
  expect(
    clinicDayRange("2026-03-08", "America/New_York").until -
      clinicDayRange("2026-03-08", "America/New_York").from,
  ).toBe(23 * 3600000);
  expect(
    clinicDayRange("2026-11-01", "America/New_York").until -
      clinicDayRange("2026-11-01", "America/New_York").from,
  ).toBe(25 * 3600000);
});
it("rejects invalid, skipped, overflowing or pre-epoch clinic days", () => {
  for (const [day, zone] of [
    ["2026-02-30", "Africa/Cairo"],
    ["2011-12-30", "Pacific/Apia"],
    ["2026-1-5", "Africa/Cairo"],
    ["1960-01-01", "Africa/Cairo"],
    ["2026-12-13", "not/a-zone"],
  ])
    expect(() => clinicDayRange(day, zone)).toThrow();
});
