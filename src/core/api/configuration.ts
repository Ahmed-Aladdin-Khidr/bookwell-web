import { Configuration } from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../auth/gateway";
const basePath = "https://api.bookwell.aladdinpop.com/v1";
export function publicConfiguration() {
  return new Configuration({ basePath, fetchApi: trustedFetch });
}
export function privateConfiguration(auth: AuthGateway, uid: string) {
  return new Configuration({
    basePath,
    accessToken: () => auth.accessToken(uid),
    fetchApi: trustedFetch,
  });
}
export function calendlyConfiguration(auth: AuthGateway, uid: string) {
  return new Configuration({
    basePath,
    accessToken: () => auth.accessToken(uid),
    fetchApi: (input, init) => guardedFetch(input, init, true),
  });
}
const trustedFetch: typeof fetch = (input, init) =>
  guardedFetch(input, init, false);
const guardedFetch = async (
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  calendly: boolean,
): Promise<Response> => {
  const url = new URL(String(input));
  if (
    url.origin !== "https://api.bookwell.aladdinpop.com" ||
    !url.pathname.startsWith("/v1/") ||
    url.username ||
    url.password
  )
    throw new Error("invalid_api_destination");
  const credentialed = calendly && init?.credentials === "include";
  if (
    credentialed &&
    !(
      init?.method === "POST" &&
      /^\/v1\/clinics\/[1-9][0-9]{0,15}\/integrations\/calendly\/(?:authorize|complete)$/.test(
        url.pathname,
      ) &&
      !url.search
    )
  )
    throw Error("invalid_credential_destination");
  return fetch(input, {
    ...init,
    credentials: credentialed ? "include" : "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([
      ...(init?.signal ? [init.signal] : []),
      AbortSignal.timeout(15000),
    ]),
  });
};
