export type PublicClinicContact = {
  publicPhone: string;
  additionalPublicPhones?: Iterable<string>;
};
export function normalizePublicPhone(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[٠-٩۰-۹]/g, (digit) => {
      const code = digit.charCodeAt(0);
      return String(code >= 0x6f0 ? code - 0x6f0 : code - 0x660);
    })
    .trim();
}
export function additionalClinicPhones(
  primary: string,
  extra: Iterable<string>,
) {
  const seen = new Set([normalizePublicPhone(primary).replace(/[^0-9]/g, "")]);
  return Array.from(extra)
    .map(normalizePublicPhone)
    .filter((phone) => {
      const key = phone.replace(/[^0-9]/g, "");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
export function publicClinicPhones(profile: PublicClinicContact) {
  const primary = normalizePublicPhone(profile.publicPhone);
  return [
    ...(primary ? [primary] : []),
    ...additionalClinicPhones(primary, profile.additionalPublicPhones ?? []),
  ];
}
