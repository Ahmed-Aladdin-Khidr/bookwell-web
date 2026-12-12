import {
  AccountApi,
  Configuration,
  type Account,
  type ProfileUpdate,
  type User,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../auth/gateway";
export type AccountGateway = {
  load: (signal: AbortSignal) => Promise<Account>;
  save: (profile: ProfileUpdate, signal: AbortSignal) => Promise<User>;
};
const basePath = "https://api.booking.aladdinpop.com/v1";
export function accountGateway(auth: AuthGateway, uid: string): AccountGateway {
  const client = new AccountApi(
    new Configuration({
      basePath,
      accessToken: () => auth.accessToken(uid),
      fetchApi: async (input, init) => {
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
      },
    }),
  );
  return {
    load: (signal) => client.createSession({ signal }),
    save: (profile, signal) =>
      client.updateProfile({ profileUpdate: profile }, { signal }),
  };
}
