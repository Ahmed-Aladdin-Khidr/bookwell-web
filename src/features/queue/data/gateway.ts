import {
  QueueApi,
  type ClinicQueue,
  type MyAppointmentQueue,
} from "@aladdin/bookwell-contract/client";
import validateQueue from "@aladdin/bookwell-contract/validators/clinic-queue";
import validateMine from "@aladdin/bookwell-contract/validators/my-appointment-queue";
import {
  publicConfiguration,
  privateConfiguration,
} from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
export type QueueGateway<T> = { load: (signal: AbortSignal) => Promise<T> };
export function publicQueueGateway(slug: string): QueueGateway<ClinicQueue> {
  const api = new QueueApi(publicConfiguration());
  return {
    load: async (signal) => {
      const result = await api.getPublicClinicQueue({ slug }, { signal });
      if (!validateQueue(result)) throw Error("invalid_queue_response");
      return result;
    },
  };
}
export function patientQueueGateway(
  auth: AuthGateway,
  uid: string,
  appointmentId: string,
): QueueGateway<MyAppointmentQueue> {
  const api = new QueueApi(privateConfiguration(auth, uid));
  return {
    load: async (signal) => {
      const result = await api.getMyAppointmentQueue(
        { appointmentId },
        { signal },
      );
      if (!validateMine(result)) throw Error("invalid_queue_response");
      return result;
    },
  };
}
export const terminalPatientQueue = (data: MyAppointmentQueue) =>
  ["completed", "cancelled", "no_show"].includes(data.status);
