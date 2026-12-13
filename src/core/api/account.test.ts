import { it, expect, vi, afterEach } from "vitest";
import { accountGateway } from "./account";
import type { AuthGateway } from "../auth/gateway";
afterEach(() => vi.unstubAllGlobals());
it("uses the current UID token and fixed HTTPS destination without cookies or redirects", async () => {
  const accessToken = vi.fn(async () => "synthetic-token");
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          user: {
            id: 1,
            name: "Synthetic",
            email: "x@example.invalid",
            phone: "",
            language: "en",
          },
          clinics: [],
        }),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const api = accountGateway(
    { accessToken } as unknown as AuthGateway,
    "expected-uid",
  );
  await api.load(new AbortController().signal);
  expect(accessToken).toHaveBeenCalledWith("expected-uid");
  const [url, options] = fetcher.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe("https://api.bookwell.aladdinpop.com/v1/session");
  expect(options).toMatchObject({
    method: "POST",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  expect(new Headers(options.headers).get("authorization")).toBe(
    "Bearer synthetic-token",
  );
});
it("does not send an account request if the signed-in identity changed", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const api = accountGateway(
    {
      accessToken: async () => {
        throw Error("identity_changed");
      },
    } as unknown as AuthGateway,
    "old",
  );
  await expect(api.load(new AbortController().signal)).rejects.toThrow(
    "identity_changed",
  );
  expect(fetcher).not.toHaveBeenCalled();
});
