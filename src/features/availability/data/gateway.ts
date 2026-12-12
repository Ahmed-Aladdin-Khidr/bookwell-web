import {
  AvailabilityApi,
  StaffApi,
  type ManagedSlot,
  type ManagedSlotPage,
  type PublicSlotPage,
  type SlotCreate,
  type StaffPage,
} from "@aladdin/bookwell-contract/client";
import {
  publicConfiguration,
  privateConfiguration,
} from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
import { measureLoad } from "../../../core/analytics/actions";
export type PublicAvailabilityGateway = {
  list: (
    slug: string,
    after: string | undefined,
    signal: AbortSignal,
  ) => Promise<PublicSlotPage>;
};
export type ManagedAvailabilityGateway = {
  list: (
    clinicId: number,
    after: string | undefined,
    signal: AbortSignal,
  ) => Promise<ManagedSlotPage>;
  practitioners: (
    clinicId: number,
    after: number | undefined,
    signal: AbortSignal,
  ) => Promise<StaffPage>;
  create: (
    clinicId: number,
    input: SlotCreate,
    signal: AbortSignal,
  ) => Promise<ManagedSlot>;
  cancel: (
    clinicId: number,
    id: string,
    signal: AbortSignal,
  ) => Promise<ManagedSlot>;
};
export function publicAvailabilityGateway(): PublicAvailabilityGateway {
  const api = new AvailabilityApi(publicConfiguration());
  return {
    list: (slug, after, signal) =>
      measureLoad(
        "clinic_availability",
        () => api.listPublicSlots({ slug, after, limit: 20 }, { signal }),
        signal,
      ),
  };
}
export function managedAvailabilityGateway(
  auth: AuthGateway,
  uid: string,
): ManagedAvailabilityGateway {
  const configuration = privateConfiguration(auth, uid),
    api = new AvailabilityApi(configuration),
    staff = new StaffApi(configuration);
  return {
    list: (clinicId, after, signal) =>
      measureLoad(
        "clinic_availability",
        () => api.listManagedSlots({ clinicId, after, limit: 20 }, { signal }),
        signal,
      ),
    practitioners: (clinicId, after, signal) =>
      measureLoad(
        "clinic_availability",
        () => staff.getStaff({ clinicId, after, limit: 25 }, { signal }),
        signal,
      ),
    create: (clinicId, slotCreate, signal) =>
      api.createSlot({ clinicId, slotCreate }, { signal }),
    cancel: (clinicId, slotId, signal) =>
      api.cancelSlot({ clinicId, slotId }, { signal }),
  };
}
