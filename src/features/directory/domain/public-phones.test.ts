import { describe, expect, it } from "vitest";
import { publicClinicPhones } from "./public-phones";

describe("published clinic phones", () => {
  it("normalizes Arabic digits and removes duplicate primary and extra numbers", () => {
    expect(
      publicClinicPhones({
        publicPhone: "+٢٠ ۱۲۳",
        additionalPublicPhones: new Set(["+20 123", "+20 456", "+٢٠ ٤٥٦"]),
      }),
    ).toEqual(["+20 123", "+20 456"]);
  });
  it("supports legacy profiles and explicitly published extra-only contacts", () => {
    expect(publicClinicPhones({ publicPhone: "" })).toEqual([]);
    expect(
      publicClinicPhones({
        publicPhone: "",
        additionalPublicPhones: new Set(["+20 456"]),
      }),
    ).toEqual(["+20 456"]);
  });
});
