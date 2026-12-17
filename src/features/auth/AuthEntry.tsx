import type { PatientContact } from "../patient-contact/contact";
import type { BookingIntent } from "../appointments/intent";
import { authWithUsage } from "../../core/analytics/auth-gateway";
import { AuthScreen } from "./AuthScreen";
import { firebaseGateway } from "../../core/auth/firebase";
import type { InvitationIntent } from "../invitations/intent";
const gateway = authWithUsage(firebaseGateway());
export default function AuthEntry({
  purpose,
  initialAiMessage,
  initialPatientContact,
  onPrivateDraftDiscard,
  initialLanguage,
  invitation,
  booking,
  platformRequested = false,
  notificationRequested = false,
  onBack,
}: {
  purpose?: "patient_ai" | "clinic_management" | "appointments";
  initialAiMessage?: string;
  initialPatientContact?: PatientContact;
  onPrivateDraftDiscard?: () => void;
  initialLanguage?: "en" | "ar";
  invitation: InvitationIntent;
  booking: BookingIntent;
  platformRequested?: boolean;
  notificationRequested?: boolean;
  onBack?: () => void;
}) {
  return (
    <AuthScreen
      onBack={onBack}
      purpose={purpose}
      initialAiMessage={initialAiMessage}
      initialPatientContact={initialPatientContact}
      onPrivateDraftDiscard={onPrivateDraftDiscard}
      initialLanguage={initialLanguage}
      notificationRequested={notificationRequested}
      gateway={gateway}
      invitation={invitation}
      booking={booking}
      platformRequested={platformRequested}
    />
  );
}
