import {
  PlatformApi,
  type PlatformClinic,
  type PlatformClinicPage,
  type PlatformOverview,
  type PlatformAuditPage,
  type PlatformModerationUpdate,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import { privateConfiguration } from "../../../core/api/configuration";
import { measureLoad, measureUsage } from "../../../core/analytics/actions";
export type PlatformGateway = {
  access: (signal: AbortSignal) => Promise<unknown>;
  overview: (signal: AbortSignal) => Promise<PlatformOverview>;
  clinics: (
    after: number | undefined,
    signal: AbortSignal,
  ) => Promise<PlatformClinicPage>;
  audit: (
    after: number | undefined,
    signal: AbortSignal,
  ) => Promise<PlatformAuditPage>;
  moderate: (
    clinicId: number,
    input: PlatformModerationUpdate,
    signal: AbortSignal,
  ) => Promise<PlatformClinic>;
};
export function platformGateway(
  auth: AuthGateway,
  uid: string,
): PlatformGateway {
  const api = new PlatformApi(privateConfiguration(auth, uid));
  return {
    access: (signal) => api.getPlatformAccess({ signal }),
    overview: (signal) =>
      measureLoad(
        "platform_admin",
        () => api.getPlatformOverview({ signal }),
        signal,
      ),
    clinics: (after, signal) =>
      measureUsage(
        "platform_admin",
        "browse_platform_clinics",
        () => api.getPlatformClinics({ after, limit: 20 }, { signal }),
        signal,
      ),
    audit: (after, signal) =>
      measureUsage(
        "platform_admin",
        "view_platform_audit",
        () => api.getPlatformAudit({ after, limit: 20 }, { signal }),
        signal,
      ),
    moderate: (clinicId, input, signal) =>
      measureUsage(
        "platform_admin",
        "moderate_clinic",
        () =>
          api.updatePlatformClinicModeration(
            { clinicId, platformModerationUpdate: input },
            { signal },
          ),
        signal,
      ),
  };
}
