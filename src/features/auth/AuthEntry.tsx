import type { BookingIntent } from "../appointments/intent";
import { authWithUsage } from "../../core/analytics/auth-gateway";
import { AuthScreen } from "./AuthScreen";
import { firebaseGateway } from "../../core/auth/firebase";
import type { InvitationIntent } from "../invitations/intent";
const gateway = authWithUsage(firebaseGateway());
export default function AuthEntry({
  invitation,
  booking,
  platformRequested = false,
}: {
  invitation: InvitationIntent;
  booking: BookingIntent;
  platformRequested?: boolean;
}) {
  return (
    <AuthScreen
      gateway={gateway}
      invitation={invitation}
      booking={booking}
      platformRequested={platformRequested}
    />
  );
}
