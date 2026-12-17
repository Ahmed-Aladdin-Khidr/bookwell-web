import { it, expect, vi, afterEach } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import { receptionGateway } from "./gateway";
import { appointment } from "../../appointments/presentation/fixtures.test-support";
afterEach(() => vi.unstubAllGlobals());
it("uses the expected UID token and sends only explicit presence on the private clinic check-in route", async () => {
  const row = {
      appointment: {
        ...appointment,
        status: "checked_in",
        checkedInAt: appointment.startsAt,
      },
      patient: {
        name: "PRIVATE synthetic patient",
        email: "patient@example.invalid",
        phone: "",
      },
    },
    accessToken = vi.fn(async (_uid: string) => "synthetic-token");
  const fetcher = vi.fn(
    async (_url, options) =>
      new Response(
        JSON.stringify(
          options.method === "GET"
            ? { appointments: [row], nextAfter: null }
            : row,
        ),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const api = receptionGateway(
      { accessToken } as unknown as AuthGateway,
      "expected-reception",
    ),
    signal = new AbortController().signal;
  await api.list(
    7,
    { from: 1800000000000, until: 1800086400000 },
    undefined,
    signal,
  );
  await api.checkIn(7, appointment.id, signal, "+12025550100");
  expect(accessToken.mock.calls.map((call) => call[0])).toEqual([
    "expected-reception",
    "expected-reception",
  ]);
  const [url, options] = fetcher.mock.calls[1] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe(
    "https://api.bookwell.aladdinpop.com/v1/clinics/7/appointments/" +
      appointment.id +
      "/check-in",
  );
  expect(JSON.parse(options.body as string)).toEqual({
    confirmPresent: true,
    patientPhone: "+12025550100",
  });
  expect(options).toMatchObject({
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  expect(new Headers(options.headers).get("authorization")).toBe(
    "Bearer synthetic-token",
  );
  const list = new URL(String(fetcher.mock.calls[0][0]));
  expect(list.searchParams.get("from")).toBe("1800000000000");
  expect(list.searchParams.get("until")).toBe("1800086400000");
  expect(list.searchParams.get("limit")).toBe("20");
});
