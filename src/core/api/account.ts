import { measureUsage, measureLoad } from "../analytics/actions";
import { privateConfiguration } from "./configuration";
import {
  AccountApi,
  ClinicsApi,
  type ClinicCreate,
  type ClinicMembership,
  type Account,
  type ProfileUpdate,
  type User,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../auth/gateway";
export type AccountGateway = {
  createClinic: (
    input: ClinicCreate,
    signal: AbortSignal,
  ) => Promise<ClinicMembership>;
  load: (signal: AbortSignal) => Promise<Account>;
  save: (profile: ProfileUpdate, signal: AbortSignal) => Promise<User>;
};
export function accountGateway(auth: AuthGateway, uid: string): AccountGateway {
  const configuration = privateConfiguration(auth, uid);
  const client = new AccountApi(configuration);
  const clinics = new ClinicsApi(configuration);
  return {
    createClinic: (input, signal) =>
      measureUsage(
        "clinic_setup",
        "create_clinic",
        () => clinics.createClinic({ clinicCreate: input }, { signal }),
        signal,
      ),
    load: (signal) =>
      measureLoad("profile", () => client.createSession({ signal }), signal),
    save: (profile, signal) =>
      measureUsage(
        "profile",
        "save_profile",
        () => client.updateProfile({ profileUpdate: profile }, { signal }),
        signal,
      ),
  };
}
