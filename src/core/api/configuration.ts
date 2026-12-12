import { Configuration } from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../auth/gateway";
const basePath = "https://api.booking.aladdinpop.com/v1";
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
const trustedFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (
    url.origin !== "https://api.booking.aladdinpop.com" ||
    !url.pathname.startsWith("/v1/") ||
    url.username ||
    url.password
  )
    throw new Error("invalid_api_destination");
  return fetch(input, {
    ...init,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([
      ...(init?.signal ? [init.signal] : []),
      AbortSignal.timeout(15000),
    ]),
  });
};
