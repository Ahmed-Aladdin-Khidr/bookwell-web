import { it, expect, vi, afterEach } from "vitest";
import { staffGateway } from "./gateway";
import type { AuthGateway } from "../../core/auth/gateway";
afterEach(() => vi.unstubAllGlobals());
it("sends email-bound invitation data only to the fixed API using the current identity and no cookies", async () => {
  const accessToken = vi.fn(async () => "synthetic");
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          invitation: {
            id: "synthetic",
            email: "staff@example.invalid",
            role: "receptionist",
            status: "pending",
            expiresAt: 123,
          },
          token: "a".repeat(43),
        }),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const client = staffGateway(
    { accessToken } as unknown as AuthGateway,
    "expected-uid",
  );
  const input = {
    email: "staff@example.invalid",
    role: "receptionist" as const,
    requestId: "11111111-1111-4111-8111-111111111111",
  };
  await client.invite(12, input, new AbortController().signal);
  expect(accessToken).toHaveBeenCalledWith("expected-uid");
  const [url, options] = fetcher.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe(
    "https://api.bookwell.aladdinpop.com/v1/clinics/12/invitations",
  );
  expect(options).toMatchObject({
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
  });
  expect(JSON.parse(String(options.body))).toEqual(input);
});
it("does not perform staff requests after the identity changes", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const api = staffGateway(
    {
      accessToken: async () => {
        throw Error("identity_changed");
      },
    } as unknown as AuthGateway,
    "old-uid",
  );
  await expect(api.remove(12, 2, new AbortController().signal)).rejects.toThrow(
    "identity_changed",
  );
  expect(fetcher).not.toHaveBeenCalled();
});
