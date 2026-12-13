import {
  CalendlyApi,
  type CalendlyConnection,
  type CalendlyAuthorization,
  type CalendlyConnectStart,
  type CalendlyConnectComplete,
  type CalendlyDisconnect,
} from "@aladdin/bookwell-contract/client";
import validateConnection from "@aladdin/bookwell-contract/validators/calendly-connection";
import validateAuthorization from "@aladdin/bookwell-contract/validators/calendly-authorization";
import { calendlyConfiguration } from "../../../core/api/configuration";
import { measureUsage } from "../../../core/analytics/actions";
import type { AuthGateway } from "../../../core/auth/gateway";
export type CalendlyGateway = {
  load: (signal: AbortSignal) => Promise<CalendlyConnection>;
  begin: (
    input: CalendlyConnectStart,
    signal: AbortSignal,
  ) => Promise<CalendlyAuthorization>;
  complete: (
    input: CalendlyConnectComplete,
    signal: AbortSignal,
  ) => Promise<CalendlyConnection>;
  disconnect: (
    input: CalendlyDisconnect,
    signal: AbortSignal,
  ) => Promise<CalendlyConnection>;
};
export function validateProviderNavigation(
  value: unknown,
): value is CalendlyAuthorization {
  if (!validateAuthorization(value)) return false;
  const url = new URL(value.authorizationUrl),
    keys = [...url.searchParams.keys()],
    expected = [
      "client_id",
      "response_type",
      "redirect_uri",
      "code_challenge_method",
      "code_challenge",
      "scope",
      "state",
    ];
  return (
    keys.length === expected.length &&
    expected.every((k) => keys.includes(k)) &&
    new Set(keys).size === keys.length &&
    url.searchParams.get("response_type") === "code" &&
    url.searchParams.get("redirect_uri") ===
      "https://api.booking.aladdinpop.com/v1/integrations/calendly/callback" &&
    url.searchParams.get("code_challenge_method") === "S256" &&
    url.searchParams.get("scope") === "users:read" &&
    /^[A-Za-z0-9_-]{8,256}$/.test(url.searchParams.get("client_id") || "") &&
    ["state", "code_challenge"].every((k) =>
      /^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get(k) || ""),
    )
  );
}
export function calendlyGateway(
  auth: AuthGateway,
  uid: string,
  clinicId: number,
): CalendlyGateway {
  if (!Number.isSafeInteger(clinicId) || clinicId < 1)
    throw Error("invalid_clinic_context");
  const api = new CalendlyApi(calendlyConfiguration(auth, uid));
  const checked = (value: unknown) => {
    if (!validateConnection(value)) throw Error("invalid_calendly_response");
    return value;
  };
  return {
    load: (signal) =>
      measureUsage(
        "clinician_integrations",
        "view_calendly",
        async () =>
          checked(await api.getCalendlyConnection({ clinicId }, { signal })),
        signal,
      ),
    begin: (input, signal) =>
      measureUsage(
        "clinician_integrations",
        "connect_calendly",
        async () => {
          const value = await api.beginCalendlyAuthorization(
            { clinicId, calendlyConnectStart: input },
            { signal, credentials: "include" },
          );
          if (!validateProviderNavigation(value))
            throw Error("invalid_calendly_authorization");
          return value;
        },
        signal,
      ),
    complete: (input, signal) =>
      measureUsage(
        "clinician_integrations",
        "complete_calendly",
        async () =>
          checked(
            await api.completeCalendlyAuthorization(
              { clinicId, calendlyConnectComplete: input },
              { signal, credentials: "include" },
            ),
          ),
        signal,
      ),
    disconnect: (input, signal) =>
      measureUsage(
        "clinician_integrations",
        "disconnect_calendly",
        async () =>
          checked(
            await api.disconnectCalendly(
              { clinicId, calendlyDisconnect: input },
              { signal },
            ),
          ),
        signal,
      ),
  };
}
