import {
  AccountApi,
  StaffApi,
  type InvitationPreview,
  type ClinicMembership,
} from "@aladdin/bookwell-contract/client";
import { privateConfiguration } from "../../core/api/configuration";
import type { AuthGateway } from "../../core/auth/gateway";
export type InvitationGateway = {
  preview: (token: string, signal: AbortSignal) => Promise<InvitationPreview>;
  accept: (token: string, signal: AbortSignal) => Promise<ClinicMembership>;
};
export function invitationGateway(
  auth: AuthGateway,
  uid: string,
): InvitationGateway {
  const config = privateConfiguration(auth, uid),
    account = new AccountApi(config),
    staff = new StaffApi(config);
  return {
    preview: async (token, signal) => {
      await account.createSession({ signal });
      return staff.previewInvitation(
        { invitationAccept: { token } },
        { signal },
      );
    },
    accept: (token, signal) =>
      staff.acceptInvitation({ invitationAccept: { token } }, { signal }),
  };
}
