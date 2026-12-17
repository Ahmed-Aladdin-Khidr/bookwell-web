import {
  AvailabilityApi,
  ReceptionApi,
  OfficeAppointmentsApi,
  QueueApi,
  ConsultationsApi,
  type OfficeAppointmentCreate,
  type StaffAppointment,
  type OfficeAppointment,
  type StaffClinicQueue,
} from "@aladdin/bookwell-contract/client";
import validateQueue from "@aladdin/bookwell-contract/validators/staff-clinic-queue";
import validateOffice from "@aladdin/bookwell-contract/validators/office-appointment";
import validateStaff from "@aladdin/bookwell-contract/validators/staff-appointment";
import { privateConfiguration } from "../../core/api/configuration";
import type { AuthGateway } from "../../core/auth/gateway";
import type { ClinicDayRange } from "../reception/data/clinic-day";
export type DeskSource = "patient" | "office";
export type DeskAction = "confirm" | "arrive" | "reject" | "start" | "complete";
export function officeGateway(
  auth: AuthGateway,
  uid: string,
  clinicId: number,
) {
  const config = privateConfiguration(auth, uid),
    reception = new ReceptionApi(config),
    office = new OfficeAppointmentsApi(config),
    slots = new AvailabilityApi(config),
    queue = new QueueApi(config),
    consultations = new ConsultationsApi(config);
  function checked<T extends StaffAppointment | OfficeAppointment>(
    row: T,
    source: DeskSource,
  ): T {
    if (!(source === "patient" ? validateStaff : validateOffice)(row))
      throw Error("invalid_desk_response");
    return row;
  }
  return {
    async load(
      range: ClinicDayRange,
      signal: AbortSignal,
      pages = { appointments: 1, slots: 1, queue: 1 },
    ) {
      const [patients, manual, available, live] = await Promise.all([
        reception.getClinicAppointments(
          { clinicId, ...range, limit: 50 },
          { signal },
        ),
        office.listOfficeAppointments(
          { clinicId, ...range, limit: 50 },
          { signal },
        ),
        slots.listManagedSlots(
          { clinicId, from: range.from, limit: 50 },
          { signal },
        ),
        queue.getStaffClinicQueue({ clinicId, limit: 50 }, { signal }),
      ]);
      if (
        !validateQueue(live) ||
        live.queueRevision == null ||
        live.queuePolicy == null
      )
        throw Error("desk_not_ready");
      for (let page = 1; page < pages.appointments; page++) {
        if (!patients.nextAfter && !manual.nextAfter) break;
        const [nextPatient, nextOffice] = await Promise.all([
          patients.nextAfter
            ? reception.getClinicAppointments(
                { clinicId, ...range, after: patients.nextAfter, limit: 50 },
                { signal },
              )
            : null,
          manual.nextAfter
            ? office.listOfficeAppointments(
                { clinicId, ...range, after: manual.nextAfter, limit: 50 },
                { signal },
              )
            : null,
        ]);
        if (nextPatient) {
          patients.appointments.push(...nextPatient.appointments);
          patients.nextAfter = nextPatient.nextAfter;
        }
        if (nextOffice) {
          manual.appointments.push(...nextOffice.appointments);
          manual.nextAfter = nextOffice.nextAfter;
        }
      }
      for (let page = 1; page < pages.slots && available.nextAfter; page++) {
        const next = await slots.listManagedSlots(
          { clinicId, from: range.from, after: available.nextAfter, limit: 50 },
          { signal },
        );
        available.slots.push(...next.slots);
        available.nextAfter = next.nextAfter;
      }
      for (let page = 1; page < pages.queue && live.nextAfter; page++) {
        const next = await queue.getStaffClinicQueue(
          { clinicId, after: live.nextAfter, limit: 50 },
          { signal },
        );
        if (!validateQueue(next) || next.queueRevision !== live.queueRevision)
          throw { response: { status: 409 } };
        live.appointments.push(...next.appointments);
        live.officeAppointments = [
          ...(live.officeAppointments ?? []),
          ...(next.officeAppointments ?? []),
        ];
        live.nextAfter = next.nextAfter;
      }
      if (live.queueRevision == null || live.queuePolicy == null)
        throw Error("desk_not_ready");
      patients.appointments.forEach((row) => checked(row, "patient"));
      manual.appointments.forEach((row) => checked(row, "office"));
      return { patients, manual, available, live };
    },
    async lookup(phone: string, signal: AbortSignal) {
      return reception.lookupClinicBookingsByPhone(
        { clinicId, bookingPhoneLookup: { phone } },
        { signal },
      );
    },
    moreSlots(after: string, signal: AbortSignal) {
      return slots.listManagedSlots({ clinicId, after, limit: 50 }, { signal });
    },
    async create(input: OfficeAppointmentCreate, signal: AbortSignal) {
      return checked(
        await office.createOfficeAppointment(
          { clinicId, officeAppointmentCreate: input },
          { signal },
        ),
        "office",
      );
    },
    async act(
      source: DeskSource,
      id: string,
      action: DeskAction,
      requestId: string,
      phone: string | undefined,
      signal: AbortSignal,
      patientName?: string,
    ) {
      const args = { clinicId, appointmentId: id },
        options = { signal };
      let row: StaffAppointment | OfficeAppointment;
      if (action === "confirm")
        row =
          source === "patient"
            ? await reception.confirmClinicAppointmentBooking(
                {
                  ...args,
                  bookingConfirmation: { confirmBooking: true, requestId },
                },
                options,
              )
            : await office.confirmOfficeAppointmentBooking(
                {
                  ...args,
                  bookingConfirmation: { confirmBooking: true, requestId },
                },
                options,
              );
      else if (action === "reject")
        row =
          source === "patient"
            ? await reception.rejectClinicAppointmentBooking(
                {
                  ...args,
                  clinicBookingRejection: {
                    confirmPhoneFollowUp: true,
                    requestId,
                  },
                },
                options,
              )
            : await office.rejectOfficeAppointmentBooking(
                {
                  ...args,
                  clinicBookingRejection: {
                    confirmPhoneFollowUp: true,
                    requestId,
                  },
                },
                options,
              );
      else if (action === "arrive") {
        if (!phone) throw Error("phone_required");
        row =
          source === "patient"
            ? await reception.confirmAppointmentCheckIn(
                {
                  ...args,
                  checkInConfirmation: {
                    confirmPresent: true,
                    patientPhone: phone,
                    ...(patientName ? { patientName } : {}),
                  },
                },
                options,
              )
            : await office.confirmOfficeAppointmentArrival(
                {
                  ...args,
                  checkInConfirmation: {
                    confirmPresent: true,
                    patientPhone: phone,
                  },
                },
                options,
              );
      } else if (action === "start")
        row =
          source === "patient"
            ? await consultations.startClinicConsultation(
                { ...args, consultationStart: { confirmStart: true } },
                options,
              )
            : await office.startOfficeConsultation(
                { ...args, consultationStart: { confirmStart: true } },
                options,
              );
      else
        row =
          source === "patient"
            ? await consultations.completeClinicConsultation(
                { ...args, consultationComplete: { confirmComplete: true } },
                options,
              )
            : await office.completeOfficeConsultation(
                { ...args, consultationComplete: { confirmComplete: true } },
                options,
              );
      return checked(row, source);
    },
    policy(
      policy: "arrival" | "managed",
      expectedRevision: number,
      requestId: string,
      signal: AbortSignal,
    ) {
      return reception.updateClinicQueueSettings(
        {
          clinicId,
          clinicQueueUpdate: { policy, expectedRevision, requestId },
        },
        { signal },
      );
    },
    async next(
      source: DeskSource,
      appointmentId: string,
      expectedRevision: number,
      requestId: string,
      signal: AbortSignal,
    ): Promise<StaffClinicQueue> {
      const result = await reception.moveClinicQueueNext(
        {
          clinicId,
          clinicQueueMoveNext: {
            source,
            appointmentId,
            expectedRevision,
            requestId,
          },
        },
        { signal },
      );
      if (!validateQueue(result)) throw Error("invalid_queue_response");
      return result;
    },
  };
}
export type OfficeGateway = ReturnType<typeof officeGateway>;
export type DeskLoad = Awaited<ReturnType<OfficeGateway["load"]>>;
