// Temporary UI preference only: no provider state/code/token or patient/form data.
// Current Firebase identity and live membership must still match before restoring.
const key = "bookwell.calendly.return";
export function saveCalendlyReturn(uid: string, clinicId: number) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ uid, clinicId }));
  } catch {
    /* Connection still works; the clinician can reopen settings. */
  }
}
export function readCalendlyReturn(uid: string): number | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== "object" ||
      !("uid" in value) ||
      !("clinicId" in value) ||
      value.uid !== uid ||
      !Number.isSafeInteger(value.clinicId) ||
      Number(value.clinicId) < 1
    ) {
      sessionStorage.removeItem(key);
      return null;
    }
    return value.clinicId as number;
  } catch {
    try {
      sessionStorage.removeItem(key);
    } catch {}
    return null;
  }
}
export function clearCalendlyReturn() {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}
