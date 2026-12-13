import { afterEach, expect, it, vi } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import {
  calendlyConfiguration,
  privateConfiguration,
} from "../../../core/api/configuration";
import { calendlyGateway, validateProviderNavigation } from "./gateway";
import {
  readCalendlyReturn,
  saveCalendlyReturn,
  clearCalendlyReturn,
} from "./return-context";
const auth = {
  accessToken: vi.fn(async () => "synthetic-token"),
} as unknown as AuthGateway;
const signal = new AbortController().signal;
const record = {
  status: "not_connected",
  version: 0,
  providerName: null,
  providerEmail: null,
  connectedAt: null,
  authorizationExpiresAt: null,
  revocationPending: false,
};
function authorization() {
  const url = new URL("https://auth.calendly.com/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: "synthetic-client",
    response_type: "code",
    redirect_uri:
      "https://api.booking.aladdinpop.com/v1/integrations/calendly/callback",
    code_challenge_method: "S256",
    code_challenge: "a".repeat(43),
    scope: "users:read",
    state: "b".repeat(43),
  }).toString();
  return { authorizationUrl: url.href, expiresAt: 1800000000000 };
}
afterEach(() => {
  vi.unstubAllGlobals();
  clearCalendlyReturn();
});
it("uses cookie credentials only for the two explicit confirmation commands", async () => {
  const fetcher = vi.fn(
    async (_url: string, init: RequestInit) =>
      new Response(
        JSON.stringify(
          String(_url).endsWith("/authorize") ? authorization() : record,
        ),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const api = calendlyGateway(auth, "expected-user", 7);
  await api.load(signal);
  await api.begin(
    { confirmConnect: true, requestId: crypto.randomUUID() },
    signal,
  );
  await api.complete(
    { confirmConnection: true, requestId: crypto.randomUUID() },
    signal,
  );
  await api.disconnect(
    {
      confirmDisconnect: true,
      expectedVersion: 0,
      requestId: crypto.randomUUID(),
    },
    signal,
  );
  expect(fetcher.mock.calls.map(([, init]) => init.credentials)).toEqual([
    "omit",
    "include",
    "include",
    "omit",
  ]);
  for (const [, init] of fetcher.mock.calls) {
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer synthetic-token",
    );
  }
  expect(auth.accessToken).toHaveBeenCalledWith("expected-user");
});
it("refuses credentialed requests to every other route before network delivery", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const request = calendlyConfiguration(auth, "user").fetchApi!;
  for (const [url, method] of [
    ["https://api.bookwell.aladdinpop.com/v1/me", "POST"],
    [
      "https://api.bookwell.aladdinpop.com/v1/clinics/1/integrations/calendly/authorize?extra=1",
      "POST",
    ],
    [
      "https://api.bookwell.aladdinpop.com/v1/clinics/1/integrations/calendly/authorize",
      "GET",
    ],
    [
      "https://evil.example/v1/clinics/1/integrations/calendly/authorize",
      "POST",
    ],
  ])
    await expect(
      request(url, { method, credentials: "include" }),
    ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
it("ordinary private requests always omit cookies even if caller asks for inclusion", async () => {
  const fetcher = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response("{}"),
  );
  vi.stubGlobal("fetch", fetcher);
  await privateConfiguration(auth, "user").fetchApi!(
    "https://api.bookwell.aladdinpop.com/v1/me",
    { credentials: "include" },
  );
  expect(fetcher.mock.calls[0][1]).toMatchObject({ credentials: "omit" });
});
it("does not send a request after the identity guard rejects the token", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const changed = {
    accessToken: async () => {
      throw Error("identity_changed");
    },
  } as unknown as AuthGateway;
  await expect(
    calendlyGateway(changed, "old-user", 1).load(signal),
  ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
it("rejects broader scopes, duplicate state, wrong callbacks and unrelated provider hosts", () => {
  expect(validateProviderNavigation(authorization())).toBe(true);
  for (const [key, value] of [
    ["scope", "users:read scheduled_events:write"],
    ["redirect_uri", "https://evil.example/callback"],
    ["code_challenge_method", "plain"],
  ]) {
    const a = authorization(),
      url = new URL(a.authorizationUrl);
    url.searchParams.set(key, value);
    expect(
      validateProviderNavigation({ ...a, authorizationUrl: url.href }),
    ).toBe(false);
  }
  const a = authorization(),
    url = new URL(a.authorizationUrl);
  url.searchParams.append("state", "c".repeat(43));
  expect(validateProviderNavigation({ ...a, authorizationUrl: url.href })).toBe(
    false,
  );
  expect(
    validateProviderNavigation({
      ...a,
      authorizationUrl: a.authorizationUrl.replace(
        "auth.calendly.com",
        "evil.example",
      ),
    }),
  ).toBe(false);
});
it("restores only the matching current UID and a safe clinic ID, never a provider secret", () => {
  saveCalendlyReturn("one", 7);
  expect(readCalendlyReturn("one")).toBe(7);
  expect(sessionStorage.getItem("bookwell.calendly.return")).toBe(
    JSON.stringify({ uid: "one", clinicId: 7 }),
  );
  expect(readCalendlyReturn("two")).toBeNull();
  expect(readCalendlyReturn("one")).toBeNull();
  sessionStorage.setItem(
    "bookwell.calendly.return",
    JSON.stringify({ uid: "one", clinicId: -1 }),
  );
  expect(readCalendlyReturn("one")).toBeNull();
});
