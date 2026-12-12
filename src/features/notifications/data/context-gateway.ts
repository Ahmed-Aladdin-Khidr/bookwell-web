import {
  AccountApi,
  AppointmentsApi,
  ReceptionApi,
  type PatientAppointment,
  type StaffAppointment,
  type ClinicMembership,
} from "@aladdin/bookwell-contract/client";
import validatePatient from "@aladdin/bookwell-contract/validators/patient-appointment";
import validateStaff from "@aladdin/bookwell-contract/validators/staff-appointment";
import { privateConfiguration } from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
export type NotificationTarget = { appointmentId: string; clinicId: number };
export type NotificationAppointmentContext = { loadedAt: number } & (
  | { view: "patient"; appointment: PatientAppointment }
  | { view: "staff"; record: StaffAppointment; clinic: ClinicMembership }
);
export type NotificationContextGateway = {
  open: (
    target: NotificationTarget,
    signal: AbortSignal,
  ) => Promise<NotificationAppointmentContext>;
};
export function notificationContextGateway(
  auth: AuthGateway,
  uid: string,
): NotificationContextGateway {
  const config = privateConfiguration(auth, uid),
    patient = new AppointmentsApi(config),
    staff = new ReceptionApi(config),
    account = new AccountApi(config);
  return {
    async open(target, signal) {
      try {
        const appointment = await patient.getMyAppointment(
          { appointmentId: target.appointmentId },
          { signal },
        );
        if (
          !validatePatient(appointment) ||
          appointment.id !== target.appointmentId ||
          appointment.clinic.clinicId !== target.clinicId
        )
          throw Error("invalid_appointment_context");
        return { view: "patient", appointment, loadedAt: Date.now() };
      } catch (error) {
        if (
          (error as { response?: { status?: number } })?.response?.status !==
          404
        )
          throw error;
      }
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      const record = await staff.getClinicAppointment(target, { signal });
      if (
        !validateStaff(record) ||
        record.appointment.id !== target.appointmentId ||
        record.appointment.clinic.clinicId !== target.clinicId
      )
        throw Error("invalid_appointment_context");
      const profile = await account.getAccount({ signal });
      const clinic = profile.clinics.find(
        (item) =>
          item.clinicId === target.clinicId &&
          (item.isOwner ||
            ["practitioner", "dentist", "receptionist"].includes(item.role)),
      );
      if (!clinic) throw { response: { status: 403 } };
      return { view: "staff", record, clinic, loadedAt: Date.now() };
    },
  };
}
