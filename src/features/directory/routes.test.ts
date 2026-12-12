import { it, expect } from "vitest";
import { directoryRoute, isClinicSlug } from "./routes";
it("recognizes English and both supported Arabic app route shapes", () => {
  expect(directoryRoute("/app/clinics/")).toEqual({ language: "en" });
  expect(directoryRoute("/ar/app/clinics/")).toEqual({ language: "ar" });
  expect(directoryRoute("/app/ar/clinics/")).toEqual({ language: "ar" });
  expect(directoryRoute("/app/")).toBeNull();
  expect(directoryRoute("/contact/")).toBeNull();
});
it("keeps invalid clinic route tails out of API slug requests", () => {
  expect(isClinicSlug("clinic-11111111-1111-4111-8111-111111111111")).toBe(
    true,
  );
  expect(isClinicSlug("../private")).toBe(false);
  expect(directoryRoute("/app/clinics/../private/")).toEqual({
    language: "en",
    slug: "../private",
  });
});
