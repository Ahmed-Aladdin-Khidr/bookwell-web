import { appPath, isClinicSlug } from "../directory/routes";
import type { Language } from "../../core/i18n/messages";
const slotIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export type BookingSelection = { clinicSlug: string; slotId: string };
export type BookingIntent = BookingSelection | { invalid: true } | null;
/** Keep only public identifiers in a short-lived fragment; never trust URL-carried times or names. */
export function bookingHref(
  language: Language,
  clinicSlug: string,
  slotId: string,
) {
  if (!isClinicSlug(clinicSlug) || !slotIdPattern.test(slotId))
    throw Error("invalid_booking_selection");
  return appPath(language) + "#book=" + clinicSlug + "/" + slotId;
}
/** Consume before Firebase/React. Nothing is stored in persistent browser state or telemetry. */
export function consumeBooking(
  location: Pick<Location, "hash" | "pathname" | "search">,
  history: Pick<History, "replaceState">,
): BookingIntent {
  if (!location.hash.startsWith("#book")) return null;
  const match = /^#book=([^/]+)\/([^/]+)$/.exec(location.hash);
  history.replaceState(null, "", location.pathname + location.search);
  return match && isClinicSlug(match[1]) && slotIdPattern.test(match[2])
    ? { clinicSlug: match[1], slotId: match[2] }
    : { invalid: true };
}
