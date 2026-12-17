/** Private UI draft. Pass explicitly to clinic booking, never AI messages or telemetry. */
export type PatientContact = Readonly<{ name: string; phone: string }>;
export type ContactError =
  "name_required" | "name_too_long" | "phone_required" | "invalid_phone";
export function normalizeContactPhone(input: string): string | null {
  const value = input
    .normalize("NFKC")
    .replace(/[٠-٩۰-۹]/g, (digit) => {
      const code = digit.codePointAt(0)!;
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    })
    .replace(/[\s()\-\u2010-\u2015]/g, "");
  return /^\+[1-9][0-9]{6,14}$/.test(value) ? value : null;
}
export function patientContact(input: {
  name: string;
  phone: string;
}):
  | { contact: PatientContact; error?: never }
  | { contact?: never; error: ContactError } {
  const name = input.name.trim();
  if (!name) return { error: "name_required" };
  if (Array.from(name).length > 100) return { error: "name_too_long" };
  if (!input.phone.trim()) return { error: "phone_required" };
  const phone = normalizeContactPhone(input.phone);
  return phone
    ? { contact: Object.freeze({ name, phone }) }
    : { error: "invalid_phone" };
}
