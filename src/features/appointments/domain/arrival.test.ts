import { it, expect } from "vitest";
import { canRequestArrival, clinicCalendarDay } from "./arrival";
import { appointment } from "../presentation/fixtures.test-support";
it("offers arrival on the booked clinic day across a UTC boundary", () => {
  const startsAt = Date.parse("2026-12-13T08:00:00Z"),
    now = Date.parse("2026-12-12T23:30:00Z"),
    item = { ...appointment, startsAt };
  expect(clinicCalendarDay(now, "Africa/Cairo")).toBe("2026-12-13");
  expect(canRequestArrival(item, now)).toBe(true);
  expect(canRequestArrival(item, Date.parse("2026-12-12T20:00:00Z"))).toBe(
    false,
  );
});
it("never offers physical arrival for video, cancelled, requested, checked-in or invalid assignments", () => {
  for (const extra of [
    { kind: "video" as const },
    { status: "cancelled" as const },
    { arrivalRequestedAt: appointment.startsAt },
    { checkedInAt: appointment.startsAt },
    { practitionerAvailable: false },
    { clinic: { ...appointment.clinic, timezone: "invalid/timezone" } },
  ])
    expect(
      canRequestArrival({ ...appointment, ...extra }, appointment.startsAt),
    ).toBe(false);
});
