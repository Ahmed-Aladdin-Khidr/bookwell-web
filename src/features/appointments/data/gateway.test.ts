import { it, expect, vi, afterEach } from "vitest";
import { appointmentGateway } from "./gateway";
import {
  selection,
  preview,
  appointment,
} from "../presentation/fixtures.test-support";
import type { AuthGateway } from "../../../core/auth/gateway";
afterEach(() => vi.unstubAllGlobals());
it("uses no bearer for clinic/slot preview and the expected UID bearer only for own booking routes", async () => {
  const accessToken = vi.fn(
    async (_expectedUid: string) => "synthetic-private-token",
  );
  const fetcher = vi.fn(
    async (input, options) =>
      new Response(
        JSON.stringify(
          String(input).endsWith("/availability/" + selection.slotId)
            ? preview.slot
            : String(input).includes("/directory/")
              ? preview.clinic
              : options?.method === "DELETE"
                ? { ...appointment, status: "cancelled" }
                : String(input).includes("/me/appointments")
                  ? { appointments: [appointment], nextAfter: null }
                  : appointment,
        ),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const api = appointmentGateway(
      { accessToken } as unknown as AuthGateway,
      "expected-patient",
    ),
    signal = new AbortController().signal;
  await api.preview(selection, signal);
  expect(accessToken).not.toHaveBeenCalled();
  for (const [, options] of fetcher.mock.calls)
    expect(new Headers(options?.headers).has("authorization")).toBe(false);
  await api.book(
    {
      slotId: selection.slotId,
      confirmClinicAccess: true,
      patientName: "Synthetic Patient",
      patientPhone: "+12025550100",
      requestId: "synthetic-request-001",
    },
    signal,
  );
  await api.list(undefined, signal);
  await api.cancel(appointment.id, signal);
  expect(accessToken).toHaveBeenCalledTimes(3);
  expect(
    accessToken.mock.calls.every((call) => call[0] === "expected-patient"),
  ).toBe(true);
  for (const [index, [url, options]] of fetcher.mock.calls.entries()) {
    expect(String(url)).toMatch(
      /^https:\/\/api\.bookwell\.aladdinpop\.com\/v1\//,
    );
    expect(options).toMatchObject({
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
    if (index >= 2)
      expect(new Headers(options?.headers).get("authorization")).toBe(
        "Bearer synthetic-private-token",
      );
  }
  const body = JSON.parse(fetcher.mock.calls[2][1].body as string);
  expect(body).toEqual({
    slotId: selection.slotId,
    confirmClinicAccess: true,
    patientName: "Synthetic Patient",
    patientPhone: "+12025550100",
    requestId: "synthetic-request-001",
  });
  expect(JSON.stringify(body)).not.toMatch(/email|patientId|status/);
});
it("does not send a private booking after the signed-in UID changes", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const api = appointmentGateway(
    {
      accessToken: async () => {
        throw Error("identity_changed");
      },
    } as unknown as AuthGateway,
    "previous-patient",
  );
  await expect(
    api.book(
      {
        slotId: selection.slotId,
        confirmClinicAccess: true,
        patientName: "Synthetic Patient",
        patientPhone: "+12025550100",
        requestId: "synthetic-request-001",
      },
      new AbortController().signal,
    ),
  ).rejects.toThrow("identity_changed");
  expect(fetcher).not.toHaveBeenCalled();
});

it("sends only deliberate presence on the authenticated owned arrival route", async () => {
  const accessToken = vi.fn(async (_uid: string) => "synthetic-token");
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          ...appointment,
          arrivalRequestedAt: appointment.startsAt,
          checkedInAt: null,
        }),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const result = await appointmentGateway(
    { accessToken } as unknown as AuthGateway,
    "expected-patient",
  ).arrive(appointment.id, new AbortController().signal);
  const [url, options] = fetcher.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe(
    "https://api.bookwell.aladdinpop.com/v1/me/appointments/" +
      appointment.id +
      "/arrival",
  );
  expect(JSON.parse(options.body as string)).toEqual({ confirmPresent: true });
  expect(accessToken).toHaveBeenCalledWith("expected-patient");
  expect(result.status).toBe("scheduled");
  expect(result.checkedInAt).toBeNull();
  expect(new Headers(options.headers).get("authorization")).toBe(
    "Bearer synthetic-token",
  );
});
