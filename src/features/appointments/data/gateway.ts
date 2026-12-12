import {
  AppointmentsApi,
  AvailabilityApi,
  DirectoryApi,
  type AppointmentCreate,
  type PatientAppointment,
  type PatientAppointmentPage,
  type PublicClinic,
  type PublicSlot,
} from "@aladdin/bookwell-contract/client";
import {
  privateConfiguration,
  publicConfiguration,
} from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
import { measureLoad } from "../../../core/analytics/actions";
import type { BookingSelection } from "../intent";
export type BookingPreview = { clinic: PublicClinic; slot: PublicSlot };
export type AppointmentGateway = {
  preview: (
    selection: BookingSelection,
    signal: AbortSignal,
  ) => Promise<BookingPreview>;
  list: (
    after: string | undefined,
    signal: AbortSignal,
  ) => Promise<PatientAppointmentPage>;
  book: (
    input: AppointmentCreate,
    signal: AbortSignal,
  ) => Promise<PatientAppointment>;
  arrive: (id: string, signal: AbortSignal) => Promise<PatientAppointment>;
  cancel: (id: string, signal: AbortSignal) => Promise<PatientAppointment>;
};
export function appointmentGateway(
  auth: AuthGateway,
  uid: string,
): AppointmentGateway {
  const privateApi = new AppointmentsApi(privateConfiguration(auth, uid)),
    configuration = publicConfiguration(),
    slots = new AvailabilityApi(configuration),
    directory = new DirectoryApi(configuration);
  return {
    preview: (selection, signal) =>
      measureLoad(
        "booking",
        async () => {
          const [clinic, slot] = await Promise.all([
            directory.getPublicClinic(
              { slug: selection.clinicSlug },
              { signal },
            ),
            slots.getPublicSlot(
              { slug: selection.clinicSlug, slotId: selection.slotId },
              { signal },
            ),
          ]);
          return { clinic, slot };
        },
        signal,
      ),
    list: (after, signal) =>
      measureLoad(
        "appointment",
        () => privateApi.listMyAppointments({ after, limit: 20 }, { signal }),
        signal,
      ),
    book: (appointmentCreate, signal) =>
      privateApi.bookAppointment({ appointmentCreate }, { signal }),
    arrive: (appointmentId, signal) =>
      privateApi.requestAppointmentArrival(
        { appointmentId, arrivalRequest: { confirmPresent: true } },
        { signal },
      ),
    cancel: (appointmentId, signal) =>
      privateApi.cancelMyAppointment({ appointmentId }, { signal }),
  };
}
