import { it, expect, vi, afterEach } from "vitest";
import { invitationGateway } from "./gateway";
import type { AuthGateway } from "../../core/auth/gateway";
afterEach(() => vi.unstubAllGlobals());
it("bootstraps the account before private preview and sends tokens in POST bodies only", async () => {
  const token = "a".repeat(43),
    accessToken = vi.fn(async () => "synthetic");
  const fetcher = vi.fn(
    async (input: RequestInfo | URL) =>
      new Response(
        JSON.stringify(
          String(input).endsWith("/session")
            ? {
                user: {
                  id: 1,
                  name: "Synthetic",
                  email: "staff@example.invalid",
                  phone: "",
                  language: "en",
                },
                clinics: [],
              }
            : {
                clinicId: 12,
                clinicName: "Synthetic clinic",
                role: "receptionist",
                expiresAt: 123,
                status: "pending",
              },
        ),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  await invitationGateway(
    { accessToken } as unknown as AuthGateway,
    "expected-uid",
  ).preview(token, new AbortController().signal);
  expect(fetcher.mock.calls.map((c) => String(c[0]))).toEqual([
    "https://api.bookwell.aladdinpop.com/v1/session",
    "https://api.bookwell.aladdinpop.com/v1/invitations/preview",
  ]);
  const options = (
    fetcher.mock.calls[1] as unknown as [string, RequestInit]
  )[1];
  expect(options).toMatchObject({
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
  });
  expect(JSON.parse(String(options.body))).toEqual({ token });
  expect(accessToken).toHaveBeenCalledWith("expected-uid");
});
