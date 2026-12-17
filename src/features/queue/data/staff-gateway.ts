import {
  QueueApi,
  ConsultationsApi,
  ReceptionApi,
  type StaffAppointment,
  type StaffClinicQueue,
} from "@aladdin/bookwell-contract/client";
import validateQueue from "@aladdin/bookwell-contract/validators/staff-clinic-queue";
import validateStaff from "@aladdin/bookwell-contract/validators/staff-appointment";
import { privateConfiguration } from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
export type ClinicalAction =
  "confirm_arrival" | "start_consultation" | "complete_consultation";
export type StaffQueueWindow = StaffClinicQueue;
export type StaffQueueGateway = {
  load: (pages: number, signal: AbortSignal) => Promise<StaffQueueWindow>;
  act: (
    action: ClinicalAction,
    appointmentId: string,
    signal: AbortSignal,
    patientPhone?: string,
  ) => Promise<StaffAppointment>;
};
export function staffQueueGateway(
  auth: AuthGateway,
  uid: string,
  clinicId: number,
): StaffQueueGateway {
  const config = privateConfiguration(auth, uid),
    queue = new QueueApi(config),
    consultations = new ConsultationsApi(config),
    reception = new ReceptionApi(config);
  return {
    async load(pages, signal) {
      if (!Number.isSafeInteger(pages) || pages < 1)
        throw Error("invalid_page_count");
      let result: StaffClinicQueue | undefined, after: string | undefined;
      const appointments: StaffAppointment[] = [],
        seen = new Set<string>();
      for (let page = 0; page < pages; page++) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        const current = await queue.getStaffClinicQueue(
          { clinicId, limit: 20, after },
          { signal },
        );
        if (!validateQueue(current)) throw Error("invalid_queue_response");
        for (const row of current.appointments)
          if (!seen.has(row.appointment.id)) {
            seen.add(row.appointment.id);
            appointments.push(row);
          }
        result = current;
        if (!current.nextAfter) break;
        if (current.nextAfter === after) throw Error("invalid_queue_cursor");
        after = current.nextAfter;
      }
      return { ...result!, appointments };
    },
    async act(action, appointmentId, signal, patientPhone) {
      const request = { clinicId, appointmentId };
      const row =
        action === "confirm_arrival"
          ? await reception.confirmAppointmentCheckIn(
              {
                ...request,
                checkInConfirmation: {
                  confirmPresent: true,
                  patientPhone: patientPhone ?? "",
                },
              },
              { signal },
            )
          : action === "start_consultation"
            ? await consultations.startClinicConsultation(
                { ...request, consultationStart: { confirmStart: true } },
                { signal },
              )
            : await consultations.completeClinicConsultation(
                { ...request, consultationComplete: { confirmComplete: true } },
                { signal },
              );
      if (!validateStaff(row)) throw Error("invalid_appointment_response");
      return row;
    },
  };
}
export function clinicalOutcome(action: ClinicalAction, row: StaffAppointment) {
  const a = row.appointment;
  if (a.kind !== "clinic") return "conflict" as const;
  if (action === "confirm_arrival")
    return a.status === "checked_in" && a.checkedInAt != null
      ? ("success" as const)
      : ("conflict" as const);
  return a.status ===
    (action === "start_consultation" ? "in_consultation" : "completed")
    ? ("success" as const)
    : ("conflict" as const);
}
