import type { AuthGateway } from "../auth/gateway";
import { measureUsage, safeOutcome, startUsageAction } from "./actions";
/** Only fixed categories reach telemetry. Credentials remain opaque operation arguments. */
export function authWithUsage(gateway: AuthGateway | null): AuthGateway | null {
  if (!gateway) return null;
  return {
    ...gateway,
    google: () =>
      measureUsage("signin", "sign_in_google", () => gateway.google()),
    signIn: (email, password) =>
      measureUsage("signin", "sign_in_email", () =>
        gateway.signIn(email, password),
      ),
    signUp: (email, password) =>
      measureUsage("signup", "signup", () => gateway.signUp(email, password)),
    recover: (email) =>
      measureUsage("recovery", "reset_password", () => gateway.recover(email)),
    verify: () =>
      measureUsage("verification", "verify_email", () => gateway.verify()),
    refresh: async () => {
      const finish = startUsageAction("verification", "check_verification");
      try {
        const result = await gateway.refresh();
        finish(
          result?.verified
            ? "success"
            : result
              ? "verification_required"
              : "permission",
        );
        return result;
      } catch (error) {
        finish(safeOutcome(error));
        throw error;
      }
    },
    signOut: () => measureUsage("profile", "sign_out", () => gateway.signOut()),
  };
}
