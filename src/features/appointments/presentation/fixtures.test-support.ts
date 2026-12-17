import type { AuthGateway } from "../../../core/auth/gateway";
import type { AccountGateway } from "../../../core/api/account";
import type {
  PatientAppointment,
  User,
} from "@aladdin/bookwell-contract/client";
import type { BookingPreview, AppointmentGateway } from "../data/gateway";
export const id = "11111111-1111-4111-8111-111111111111";
export const selection = { clinicSlug: "clinic-" + id, slotId: id };
export const user: User = {
  id: 1,
  email: "synthetic@example.invalid",
  name: "Synthetic patient",
  phone: "+12025550100",
  language: "en",
};
export const preview: BookingPreview = {
  clinic: {
    clinicId: 7,
    slug: selection.clinicSlug,
    timezone: "Africa/Cairo",
    profile: {
      name: "Synthetic public clinic",
      nameAr: "عيادة تجريبية",
      specialty: "General medicine",
      specialtyAr: "طب عام",
      location: "Synthetic city",
      locationAr: "مدينة تجريبية",
      description: "",
      descriptionAr: "",
      publicEmail: "desk@example.invalid",
      publicPhone: "",
    },
  },
  slot: {
    id,
    publicName: "Synthetic clinician",
    publicNameAr: "ممارس تجريبي",
    startsAt: 1800000000000,
    endsAt: 1800001800000,
    kind: "clinic",
  },
};
export const appointment: PatientAppointment = {
  id,
  slotId: id,
  clinic: {
    clinicId: 7,
    slug: selection.clinicSlug,
    timezone: "Africa/Cairo",
    name: "Synthetic public clinic",
    nameAr: "عيادة تجريبية",
    location: "Synthetic city",
    locationAr: "مدينة تجريبية",
    publicEmail: "desk@example.invalid",
    publicPhone: "",
  },
  practitioner: {
    publicName: "Synthetic clinician",
    publicNameAr: "ممارس تجريبي",
  },
  startsAt: 1800000000000,
  endsAt: 1800001800000,
  kind: "clinic",
  status: "scheduled",
  practitionerAvailable: true,
};
export const auth = {} as AuthGateway;
export const profiles: AccountGateway = {
  load: async () => ({ user, clinics: [] }),
  save: async (input) => ({ ...user, ...input }),
  createClinic: async () => {
    throw Error("unused");
  },
};
export const client: AppointmentGateway = {
  preview: async () => preview,
  list: async () => ({ appointments: [appointment], nextAfter: null }),
  book: async () => appointment,
  arrive: async () => ({
    ...appointment,
    arrivalRequestedAt: appointment.startsAt,
  }),
  cancel: async () => ({ ...appointment, status: "cancelled" }),
};
