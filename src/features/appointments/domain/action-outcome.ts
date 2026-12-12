import type { PatientAppointment } from "@aladdin/bookwell-contract/client";
/** A successful HTTP response may be an idempotent replay of a changed record. */
export function appointmentActionOutcome(
  action:
    | "book_appointment"
    | "request_arrival"
    | "confirm_arrival"
    | "cancel_appointment",
  appointment: Pick<
    PatientAppointment,
    "status" | "kind" | "arrivalRequestedAt" | "checkedInAt"
  >,
): "success" | "conflict" {
  if (action === "book_appointment")
    return ["scheduled", "checked_in", "in_consultation"].includes(
      appointment.status,
    )
      ? "success"
      : "conflict";
  if (action === "cancel_appointment")
    return appointment.status === "cancelled" ? "success" : "conflict";
  if (appointment.kind !== "clinic") return "conflict";
  if (action === "confirm_arrival")
    return appointment.status === "checked_in" &&
      appointment.checkedInAt != null
      ? "success"
      : "conflict";
  return (appointment.status === "scheduled" &&
    appointment.arrivalRequestedAt != null) ||
    (appointment.status === "checked_in" && appointment.checkedInAt != null)
    ? "success"
    : "conflict";
}
