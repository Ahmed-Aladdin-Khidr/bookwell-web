import { afterEach, beforeEach, it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  ClinicMembership,
  ManagedSlot,
  PublicClinic,
  SlotCreate,
} from "@aladdin/bookwell-contract/client";
import type {
  ManagedAvailabilityGateway,
  PublicAvailabilityGateway,
} from "../data/gateway";
import { SlotForm } from "./SlotForm";
import { ManagedAvailabilityPanel } from "./ManagedAvailabilityPanel";
import { PublicAvailabilityPanel } from "./PublicAvailabilityPanel";
import { usage } from "../../../core/analytics/browser";
const clinic: ClinicMembership = {
  clinicId: 7,
  name: "Private workspace",
  slug: "clinic-11111111-1111-4111-8111-111111111111",
  timezone: "Africa/Cairo",
  role: "practitioner",
  isOwner: true,
};
const slot: ManagedSlot = {
  id: "11111111-1111-4111-8111-111111111111",
  practitionerId: 2,
  publicName: "Synthetic public clinician",
  publicNameAr: "ممارس تجريبي",
  startsAt: Date.UTC(2025, 0, 15, 7),
  endsAt: Date.UTC(2025, 0, 15, 7, 30),
  kind: "clinic",
  status: "open",
};
const publicClinic: PublicClinic = {
  clinicId: 7,
  slug: clinic.slug,
  timezone: clinic.timezone,
  profile: {
    name: "Public clinic",
    nameAr: "عيادة عامة",
    specialty: "General medicine",
    specialtyAr: "طب عام",
    location: "Synthetic city",
    locationAr: "مدينة تجريبية",
    description: "",
    descriptionAr: "",
    publicEmail: "",
    publicPhone: "",
  },
};
beforeEach(() => vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2025, 0, 14)));
afterEach(() => vi.restoreAllMocks());
function client(overrides: Partial<ManagedAvailabilityGateway> = {}) {
  return {
    list: vi.fn(async () => ({ slots: [slot], nextAfter: null })),
    practitioners: vi.fn(async () => ({ members: [], nextAfter: null })),
    create: vi.fn(async () => slot),
    cancel: vi.fn(async () => ({ ...slot, status: "cancelled" as const })),
    ...overrides,
  } satisfies ManagedAvailabilityGateway;
}
async function fillTime(value = "2025-01-15T09:00") {
  const actor = userEvent.setup();
  await actor.type(
    screen.getByLabelText("Public practitioner name", { exact: true }),
    "Explicit public label",
  );
  fireEvent.change(screen.getByLabelText("Date and time at the clinic"), {
    target: { value },
  });
  await actor.click(screen.getByRole("checkbox"));
  return actor;
}
it("public practitioner labels start empty and editing resets publication consent", async () => {
  render(
    <SlotForm
      language="en"
      timeZone="Africa/Cairo"
      accountId={2}
      owner
      members={[
        {
          accountId: 2,
          name: "Private account name",
          email: "private@example.invalid",
          role: "practitioner",
          isOwner: false,
        },
      ]}
      busy={false}
      save={vi.fn()}
    />,
  );
  expect(
    screen.getByLabelText("Public practitioner name", { exact: true }),
  ).toHaveValue("");
  const actor = await fillTime();
  expect(screen.getByRole("checkbox")).toBeChecked();
  await actor.type(
    screen.getByLabelText("Public practitioner name", { exact: true }),
    " edited",
  );
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});
it("creates an exact clinic-zone instant, retains the request key after failure and excludes entered values from analytics", async () => {
  const save = vi
      .fn()
      .mockRejectedValueOnce({
        response: { status: 409 },
        message: "private provider response",
      })
      .mockResolvedValueOnce(slot),
    track = vi.spyOn(usage, "track").mockImplementation(() => {});
  render(
    <SlotForm
      language="en"
      timeZone="Africa/Cairo"
      accountId={2}
      owner={false}
      members={[]}
      busy={false}
      save={save}
    />,
  );
  const actor = await fillTime();
  await actor.click(screen.getByRole("button", { name: "Add time" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This time is no longer available",
  );
  expect(
    screen.getByLabelText("Public practitioner name", { exact: true }),
  ).toHaveValue("Explicit public label");
  await actor.click(screen.getByRole("button", { name: "Add time" }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  const input = save.mock.calls[0][0] as SlotCreate;
  expect(input).toMatchObject({
    practitionerId: 2,
    publicName: "Explicit public label",
    startsAt: Date.UTC(2025, 0, 15, 7),
    durationMinutes: 30,
    confirmPublic: true,
  });
  expect(save.mock.calls[1][0]).toEqual(input);
  expect(track.mock.calls.map((call) => call[0])).toContain("action_failure");
  expect(track.mock.calls.map((call) => call[0])).toContain("action_success");
  expect(JSON.stringify(track.mock.calls)).not.toMatch(
    /Explicit public|private provider|2025-01/,
  );
  // Elapsed timings can contain any digit sequence; validate the exact telemetry
  // shape rather than treating a coincidental numeric substring as leaked input.
  for (const [event, eventScreen, details] of track.mock.calls) {
    expect(eventScreen).toBe("clinic_availability");
    expect(details).toEqual(
      event === "action_attempt"
        ? { action: "create_slot" }
        : {
            action: "create_slot",
            outcome: event === "action_success" ? "success" : "conflict",
            duration: expect.any(Number),
          },
    );
  }
});
it("a repeated local time needs a chosen offset instead of guessing which appointment was intended", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2025, 10, 1));
  const save = vi.fn(async (_input: SlotCreate) => slot);
  render(
    <SlotForm
      language="en"
      timeZone="America/New_York"
      accountId={2}
      owner={false}
      members={[]}
      busy={false}
      save={save}
    />,
  );
  const actor = await fillTime("2025-11-02T01:30");
  await actor.click(screen.getByRole("button", { name: "Add time" }));
  expect(save).not.toHaveBeenCalled();
  await actor.selectOptions(
    screen.getByLabelText(
      "This clock time occurs twice. Choose its UTC offset.",
    ),
    "later",
  );
  await actor.click(screen.getByRole("checkbox"));
  await actor.click(screen.getByRole("button", { name: "Add time" }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0]).toMatchObject({
    startsAt: Date.UTC(2025, 10, 2, 6, 30),
  });
});
it("a nonexistent daylight-saving clock time never reaches the API", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2025, 2, 1));
  const save = vi.fn();
  render(
    <SlotForm
      language="en"
      timeZone="America/New_York"
      accountId={2}
      owner={false}
      members={[]}
      busy={false}
      save={save}
    />,
  );
  const actor = await fillTime("2025-03-09T02:30");
  await actor.click(screen.getByRole("button", { name: "Add time" }));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a valid time");
});
it("receptionists can read times without practitioner choices, mutation controls or creation form", async () => {
  const api = client();
  render(
    <ManagedAvailabilityPanel
      clinic={{ ...clinic, role: "receptionist", isOwner: false }}
      accountId={2}
      language="en"
      client={api}
    />,
  );
  expect(await screen.findByText(slot.publicName)).toBeVisible();
  expect(api.practitioners).not.toHaveBeenCalled();
  expect(screen.queryByRole("form")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Withdraw time" }),
  ).not.toBeInTheDocument();
});
it("withdrawing an open time requires confirmation and keeps a cancelled status in the staff view", async () => {
  const api = client(),
    actor = userEvent.setup();
  render(
    <ManagedAvailabilityPanel
      clinic={clinic}
      accountId={1}
      language="en"
      client={api}
    />,
  );
  const withdraw = await screen.findByRole("button", {
    name: "Withdraw time",
  });
  await actor.click(withdraw);
  expect(api.cancel).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("button", { name: "Saving…", hidden: true }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Keep time" })).toHaveFocus();
  await actor.click(screen.getByRole("button", { name: "Keep time" }));
  expect(withdraw).toHaveFocus();
  await actor.click(withdraw);
  await actor.click(
    within(screen.getByRole("group", { name: "Withdraw time" })).getByRole(
      "button",
      { name: "Withdraw time" },
    ),
  );
  await waitFor(() =>
    expect(api.cancel).toHaveBeenCalledWith(
      7,
      slot.id,
      expect.any(AbortSignal),
    ),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Appointment time withdrawn",
  );
  expect(screen.getByText("Withdrawn", { exact: true })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Withdraw time" }),
  ).not.toBeInTheDocument();
});
it("unmounting the private workspace cancels outstanding clinic and staff requests", async () => {
  const signals: AbortSignal[] = [];
  const pending = (_id: number, _after: unknown, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<never>(() => {});
  };
  const api = client({ list: vi.fn(pending), practitioners: vi.fn(pending) });
  const view = render(
    <ManagedAvailabilityPanel
      clinic={clinic}
      accountId={1}
      language="en"
      client={api}
    />,
  );
  expect(signals).toHaveLength(2);
  view.unmount();
  expect(signals.every((signal) => signal.aborted)).toBe(true);
});
it("public Arabic availability paginates without duplicates and refreshing removes withdrawn times", async () => {
  const { practitionerId: _private, status: _status, ...publicSlot } = slot;
  const extra = { ...publicSlot, id: "22222222-2222-4222-8222-222222222222" };
  const api = {
    list: vi
      .fn()
      .mockResolvedValueOnce({ slots: [publicSlot], nextAfter: "cursor" })
      .mockResolvedValueOnce({ slots: [publicSlot, extra], nextAfter: null })
      .mockResolvedValueOnce({ slots: [], nextAfter: null }),
  } satisfies PublicAvailabilityGateway;
  const actor = userEvent.setup();
  render(
    <PublicAvailabilityPanel
      clinic={publicClinic}
      language="ar"
      client={api}
    />,
  );
  expect(await screen.findByText("ممارس تجريبي")).toBeVisible();
  await actor.click(
    screen.getByRole("button", { name: "عرض المزيد من الأوقات" }),
  );
  await waitFor(() =>
    expect(screen.getAllByText("ممارس تجريبي")).toHaveLength(2),
  );
  await actor.click(screen.getByRole("button", { name: "تحديث الأوقات" }));
  expect(
    await screen.findByText("لا توجد أوقات مواعيد متاحة بعد."),
  ).toBeVisible();
  expect(api.list.mock.calls[1]).toEqual([
    clinic.slug,
    "cursor",
    expect.any(AbortSignal),
  ]);
});
