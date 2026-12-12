import { AuthScreen } from "./AuthScreen";
import { firebaseGateway } from "../../core/auth/firebase";
import type { InvitationIntent } from "../invitations/intent";
const gateway = firebaseGateway();
export default function AuthEntry({
  invitation,
}: {
  invitation: InvitationIntent;
}) {
  return <AuthScreen gateway={gateway} invitation={invitation} />;
}
