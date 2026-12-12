import {
  DirectoryApi,
  type DirectorySettings,
  type DirectoryUpdate,
} from "@aladdin/bookwell-contract/client";
import { privateConfiguration } from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
export type DirectoryOwnerGateway = {
  load: (clinicId: number, signal: AbortSignal) => Promise<DirectorySettings>;
  save: (
    clinicId: number,
    input: DirectoryUpdate,
    signal: AbortSignal,
  ) => Promise<DirectorySettings>;
};
export function directoryOwnerGateway(
  auth: AuthGateway,
  uid: string,
): DirectoryOwnerGateway {
  const api = new DirectoryApi(privateConfiguration(auth, uid));
  return {
    load: (clinicId, signal) =>
      api.getClinicDirectorySettings({ clinicId }, { signal }),
    save: (clinicId, directoryUpdate, signal) =>
      api.updateClinicDirectorySettings(
        { clinicId, directoryUpdate },
        { signal },
      ),
  };
}
