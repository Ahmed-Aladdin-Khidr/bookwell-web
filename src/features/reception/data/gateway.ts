import {
  ReceptionApi,
  type StaffAppointment,
  type StaffAppointmentPage,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import { privateConfiguration } from "../../../core/api/configuration";
import { measureLoad } from "../../../core/analytics/actions";
import type { ClinicDayRange } from "./clinic-day";
export type ReceptionGateway = {
  list: (
    clinicId: number,
    range: ClinicDayRange,
    after: string | undefined,
    signal: AbortSignal,
  ) => Promise<StaffAppointmentPage>;
  checkIn: (
    clinicId: number,
    appointmentId: string,
    signal: AbortSignal,
    patientPhone: string,
  ) => Promise<StaffAppointment>;
};
export function receptionGateway(
  auth: AuthGateway,
  uid: string,
): ReceptionGateway {
  const api = new ReceptionApi(privateConfiguration(auth, uid));
  return {
    list: (clinicId, range, after, signal) =>
      measureLoad(
        "clinic",
        () =>
          api.getClinicAppointments(
            { clinicId, ...range, after, limit: 20 },
            { signal },
          ),
        signal,
      ),
    checkIn: (clinicId, appointmentId, signal, patientPhone) =>
      api.confirmAppointmentCheckIn(
        {
          clinicId,
          appointmentId,
          checkInConfirmation: { confirmPresent: true, patientPhone },
        },
        { signal },
      ),
  };
}
