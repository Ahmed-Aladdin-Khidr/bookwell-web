import { it, expect, vi, afterEach } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import { notificationContextGateway } from "./context-gateway";
import {
  appointment,
  user,
} from "../../appointments/presentation/fixtures.test-support";
const target = { appointmentId: appointment.id, clinicId: 7 };
const staff = {
  appointment,
  patient: {
    name: "PRIVATE patient",
    email: "patient@example.invalid",
    phone: "",
  },
  canManageConsultation: true,
};
const clinic = {
  clinicId: 7,
  name: "PRIVATE workspace",
  slug: appointment.clinic.slug,
  timezone: "Africa/Cairo",
  role: "practitioner",
  isOwner: false,
};
afterEach(() => vi.unstubAllGlobals());
it("reauthorizes patient context without scanning staff records", async () => {
  const token = vi.fn(async (_uid: string) => "synthetic-token"),
    fetcher = vi.fn(async () => Response.json(appointment));
  vi.stubGlobal("fetch", fetcher);
  const result = await notificationContextGateway(
    { accessToken: token } as unknown as AuthGateway,
    "expected-user",
  ).open(target, new AbortController().signal);
  expect(result.view).toBe("patient");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(token).toHaveBeenCalledExactlyOnceWith("expected-user");
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(calls[0][0]).toBe(
    "https://api.bookwell.aladdinpop.com/v1/me/appointments/" + appointment.id,
  );
  expect(calls[0][1]).toMatchObject({
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
});
it("opens staff context only after an ownership404 and current server membership read", async () => {
  const token = vi.fn(async (_uid: string) => "synthetic-token"),
    fetcher = vi.fn(async (url: string) =>
      url.includes("/me/appointments/")
        ? Response.json({ code: "appointment_not_found" }, { status: 404 })
        : url.endsWith("/me")
          ? Response.json({ user, clinics: [clinic] })
          : Response.json(staff),
    );
  vi.stubGlobal("fetch", fetcher);
  const result = await notificationContextGateway(
    { accessToken: token } as unknown as AuthGateway,
    "expected-user",
  ).open(target, new AbortController().signal);
  expect(result.view).toBe("staff");
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(calls.map(([url]) => new URL(url).pathname)).toEqual([
    "/v1/me/appointments/" + appointment.id,
    "/v1/clinics/7/appointments/" + appointment.id,
    "/v1/me",
  ]);
  expect(
    calls.every(
      ([, init]) =>
        new Headers(init.headers).get("authorization") ===
        "Bearer synthetic-token",
    ),
  ).toBe(true);
});
it("does not fall back after identity denial and rejects cross-clinic context mismatches", async () => {
  const api = notificationContextGateway(
    { accessToken: async () => "synthetic-token" } as unknown as AuthGateway,
    "user",
  );
  const denied = vi.fn(async () =>
    Response.json({ code: "sign_in_required" }, { status: 401 }),
  );
  vi.stubGlobal("fetch", denied);
  await expect(
    api.open(target, new AbortController().signal),
  ).rejects.toMatchObject({ response: { status: 401 } });
  expect(denied).toHaveBeenCalledTimes(1);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        ...appointment,
        clinic: { ...appointment.clinic, clinicId: 8 },
      }),
    ),
  );
  await expect(api.open(target, new AbortController().signal)).rejects.toThrow(
    "invalid_appointment_context",
  );
});
