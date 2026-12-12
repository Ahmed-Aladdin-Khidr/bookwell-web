import { it, expect, vi } from "vitest";
import { render, screen, waitFor, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlatformPanel } from "./PlatformPanel";
import type { PlatformGateway } from "../data/gateway";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { PlatformClinic } from "@aladdin/bookwell-contract/client";
const auth = {} as AuthGateway;
const clinic: PlatformClinic = {
  clinicId: 7,
  name: "PRIVATE synthetic clinic",
  slug: "synthetic-clinic",
  timezone: "Africa/Cairo",
  published: true,
  moderationStatus: "active",
  moderationVersion: 0,
};
const gateway = (): PlatformGateway => ({
  access: vi.fn(async () => ({ role: "platform_admin" })),
  overview: vi.fn(async () => ({
    registeredAccounts: 3,
    clinics: 1,
    publishedClinics: 1,
    pausedClinics: 0,
    scheduledAppointments: 1,
    checkedInAppointments: 0,
    usageEventsLast24Hours: 4,
    generatedAt: 1800000000000,
  })),
  clinics: vi.fn(async () => ({ clinics: [clinic], nextAfter: null })),
  audit: vi.fn(async () => ({ entries: [], nextAfter: null })),
  moderate: vi.fn(async () => ({
    ...clinic,
    moderationStatus: "paused" as const,
    moderationVersion: 1,
  })),
});
it("requires deliberate categorical review, retains the request ID on uncertain retries and reloads current state", async () => {
  const api = gateway();
  vi.mocked(api.moderate)
    .mockRejectedValueOnce(Error("PRIVATE provider failure"))
    .mockResolvedValueOnce({
      ...clinic,
      moderationStatus: "paused",
      moderationVersion: 1,
    });
  render(
    <PlatformPanel auth={auth} uid="stakeholder" language="en" client={api} />,
  );
  await screen.findByText(clinic.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Pause public bookings" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Confirm change" }));
  expect(api.moderate).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a reason");
  await userEvent.selectOptions(screen.getByRole("combobox"), "quality_review");
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(screen.getByRole("button", { name: "Confirm change" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "could not be loaded",
  );
  expect(
    screen.queryByText("PRIVATE provider failure"),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Confirm change" }));
  expect(
    await screen.findByText("Change saved. Platform data has been refreshed."),
  ).toBeVisible();
  const calls = vi.mocked(api.moderate).mock.calls;
  expect(calls).toHaveLength(2);
  expect(calls[0][1]).toEqual(calls[1][1]);
  expect(calls[0][1]).toEqual({
    status: "paused",
    reason: "quality_review",
    expectedVersion: 0,
    requestId: expect.any(String),
  });
  expect(api.clinics).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});
it("never loads operational data after denied access and clears data on later permission loss", async () => {
  const api = gateway();
  vi.mocked(api.access).mockRejectedValueOnce({ response: { status: 403 } });
  const view = render(
    <PlatformPanel auth={auth} uid="not-admin" language="en" client={api} />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Private results have been cleared",
  );
  expect(api.overview).not.toHaveBeenCalled();
  expect(api.clinics).not.toHaveBeenCalled();
  view.rerender(
    <PlatformPanel auth={auth} uid="stakeholder" language="en" client={api} />,
  );
  await screen.findByText(clinic.name);
  vi.mocked(api.audit).mockRejectedValueOnce({ response: { status: 403 } });
  await userEvent.click(
    screen.getByRole("button", { name: "Moderation history" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Private results have been cleared",
  );
  expect(screen.queryByText(clinic.name)).not.toBeInTheDocument();
});
it("UID replacement and disposal abort pending reads and late responses cannot restore an old workspace", async () => {
  const api = gateway();
  let resolve!: (
    value: Awaited<ReturnType<PlatformGateway["clinics"]>>,
  ) => void;
  let signal: AbortSignal | undefined;
  vi.mocked(api.clinics).mockImplementationOnce((_after, value) => {
    signal = value;
    return new Promise((done) => (resolve = done));
  });
  const view = render(
    <PlatformPanel auth={auth} uid="first" language="en" client={api} />,
  );
  await waitFor(() => expect(api.clinics).toHaveBeenCalledTimes(1));
  view.rerender(
    <PlatformPanel
      auth={auth}
      uid="second"
      language="en"
      client={{
        ...api,
        access: vi.fn(async () => {
          throw { response: { status: 403 } };
        }),
      }}
    />,
  );
  expect(signal?.aborted).toBe(true);
  await screen.findByRole("alert");
  await act(async () => resolve({ clinics: [clinic], nextAfter: null }));
  expect(screen.queryByText(clinic.name)).not.toBeInTheDocument();
  view.unmount();
});
it("conflicting moderation clears stale rows and forces a refresh before another review", async () => {
  const api = gateway();
  vi.mocked(api.moderate).mockRejectedValueOnce({ response: { status: 409 } });
  render(
    <PlatformPanel auth={auth} uid="stakeholder" language="en" client={api} />,
  );
  await screen.findByText(clinic.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Pause public bookings" }),
  );
  await userEvent.selectOptions(
    screen.getByRole("combobox"),
    "security_review",
  );
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(screen.getByRole("button", { name: "Confirm change" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Refresh before making another change",
  );
  expect(screen.queryByText(clinic.name)).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Refresh platform" }),
  );
  await screen.findByText(clinic.name);
});
it("Arabic uses an explicit review and displays a bounded audit without raw identity or actor payloads", async () => {
  const api = gateway();
  vi.mocked(api.audit).mockResolvedValueOnce({
    entries: [
      {
        id: 1,
        clinicId: 7,
        actorKey: "a".repeat(64),
        status: "paused",
        reason: "quality_review",
        version: 1,
        occurredAt: 1800000000000,
      },
    ],
    nextAfter: null,
  });
  render(
    <PlatformPanel auth={auth} uid="stakeholder" language="ar" client={api} />,
  );
  await screen.findByText(clinic.name);
  await userEvent.click(screen.getByRole("button", { name: "سجل المراجعة" }));
  const list = screen.getAllByRole("list")[1];
  expect(await within(list).findByText(/مراجعة الجودة/)).toBeVisible();
  expect(list.textContent).not.toContain("a".repeat(64));
  await userEvent.click(
    screen.getByRole("button", { name: "إيقاف الحجوزات العامة" }),
  );
  expect(screen.getByRole("group")).toHaveAccessibleName(
    "مراجعة إيقاف العيادة",
  );
  expect(api.moderate).not.toHaveBeenCalled();
});
it("in-flight mutation disables duplicates and is aborted on disposal", async () => {
  const api = gateway();
  let signal: AbortSignal | undefined;
  vi.mocked(api.moderate).mockImplementation((_id, _body, value) => {
    signal = value;
    return new Promise(() => {});
  });
  const view = render(
    <PlatformPanel auth={auth} uid="stakeholder" language="en" client={api} />,
  );
  await screen.findByText(clinic.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Pause public bookings" }),
  );
  await userEvent.selectOptions(screen.getByRole("combobox"), "owner_request");
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(screen.getByRole("button", { name: "Confirm change" }));
  expect(screen.getByRole("button", { name: "Confirm change" })).toBeDisabled();
  expect(api.moderate).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(signal?.aborted).toBe(true);
});
