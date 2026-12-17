import { describe, expect, it } from "vitest";
import { normalizeContactPhone, patientContact } from "./contact";
describe("private patient contact draft", () => {
  it.each([
    " +1 (202) 555-0100 ",
    "+١٢٠٢٥٥٥٠١٠٠",
    "+۱۲۰۲۵۵۵۰۱۰۰",
    "＋１２０２５５５０１００",
  ])("normalizes international and localized formatting: %s", (input) => {
    expect(normalizeContactPhone(input)).toBe("+12025550100");
  });
  it.each([
    "",
    "01012345678",
    "+02025550100",
    "+1",
    "+1202555010012345",
    "+1202CALLME",
    "tel:+12025550100",
    "+12025550100x2",
  ])("rejects incomplete or non-phone input: %s", (input) => {
    expect(normalizeContactPhone(input)).toBeNull();
  });
  it("requires name and phone, with bounded trimmed names and no input mutation", () => {
    const input = { name: "  Synthetic patient  ", phone: "+1 (202) 555-0100" };
    expect(patientContact(input)).toEqual({
      contact: { name: "Synthetic patient", phone: "+12025550100" },
    });
    expect(input.name).toBe("  Synthetic patient  ");
    expect(patientContact({ name: "  ", phone: input.phone })).toEqual({
      error: "name_required",
    });
    expect(
      patientContact({ name: "x".repeat(101), phone: input.phone }),
    ).toEqual({ error: "name_too_long" });
    expect(patientContact({ name: input.name, phone: " " })).toEqual({
      error: "phone_required",
    });
    expect(patientContact({ name: input.name, phone: "local" })).toEqual({
      error: "invalid_phone",
    });
  });
});
