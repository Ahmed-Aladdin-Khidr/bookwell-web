import { measureUsage, measureLoad } from "../../core/analytics/actions";
import {
  StaffApi,
  type InvitationCreate,
  type InvitationCreated,
  type InvitationsPage,
  type StaffPage,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../core/auth/gateway";
import { privateConfiguration } from "../../core/api/configuration";
export type StaffGateway = {
  members: (
    clinicId: number,
    after: number | undefined,
    signal: AbortSignal,
  ) => Promise<StaffPage>;
  invitations: (
    clinicId: number,
    after: string | undefined,
    signal: AbortSignal,
  ) => Promise<InvitationsPage>;
  invite: (
    clinicId: number,
    input: InvitationCreate,
    signal: AbortSignal,
  ) => Promise<InvitationCreated>;
  revoke: (
    clinicId: number,
    id: string,
    signal: AbortSignal,
  ) => Promise<unknown>;
  remove: (
    clinicId: number,
    id: number,
    signal: AbortSignal,
  ) => Promise<unknown>;
};
export function staffGateway(auth: AuthGateway, uid: string): StaffGateway {
  const api = new StaffApi(privateConfiguration(auth, uid));
  return {
    members: (clinicId, after, signal) =>
      measureLoad(
        "staff_team",
        () => api.getStaff({ clinicId, after, limit: 25 }, { signal }),
        signal,
      ),
    invitations: (clinicId, after, signal) =>
      measureLoad(
        "staff_team",
        () => api.getInvitations({ clinicId, after, limit: 25 }, { signal }),
        signal,
      ),
    invite: (clinicId, invitationCreate, signal) =>
      measureUsage(
        "staff_team",
        "invite_staff",
        () => api.createInvitation({ clinicId, invitationCreate }, { signal }),
        signal,
      ),
    revoke: (clinicId, invitationId, signal) =>
      measureUsage(
        "staff_team",
        "revoke_invite",
        () => api.revokeInvitation({ clinicId, invitationId }, { signal }),
        signal,
      ),
    remove: (clinicId, accountId, signal) =>
      measureUsage(
        "staff_team",
        "remove_staff",
        () => api.removeStaff({ clinicId, accountId }, { signal }),
        signal,
      ),
  };
}
