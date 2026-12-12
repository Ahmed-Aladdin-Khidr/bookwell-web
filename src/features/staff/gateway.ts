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
      api.getStaff({ clinicId, after, limit: 25 }, { signal }),
    invitations: (clinicId, after, signal) =>
      api.getInvitations({ clinicId, after, limit: 25 }, { signal }),
    invite: (clinicId, invitationCreate, signal) =>
      api.createInvitation({ clinicId, invitationCreate }, { signal }),
    revoke: (clinicId, invitationId, signal) =>
      api.revokeInvitation({ clinicId, invitationId }, { signal }),
    remove: (clinicId, accountId, signal) =>
      api.removeStaff({ clinicId, accountId }, { signal }),
  };
}
