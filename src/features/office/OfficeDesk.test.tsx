import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import type {
  ClinicMembership,
  OfficeAppointment,
  StaffAppointment,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../core/auth/gateway";
import { OfficeDesk } from "./OfficeDesk";
import type { DeskLoad, OfficeGateway } from "./gateway";
import { clinicDayRange, clinicToday } from "../reception/data/clinic-day";
const id = "11111111-1111-4111-8111-111111111111",
  slotId = "22222222-2222-4222-8222-222222222222";
const clinic: ClinicMembership = {
  clinicId: 7,
  name: "Synthetic clinic",
  slug: "clinic-" + id,
  timezone: "Africa/Cairo",
  role: "receptionist",
  isOwner: false,
};
function fixture() {
  const day = clinicToday(clinic.timezone),
    start = clinicDayRange(day, clinic.timezone).from + 12 * 3600000;
  const patient: StaffAppointment = {
    appointment: {
      id,
      slotId,
      clinic: {
        clinicId: 7,
        slug: clinic.slug,
        name: "Synthetic clinic",
        nameAr: "عيادة تجريبية",
        location: "Synthetic city",
        locationAr: "مدينة تجريبية",
        publicPhone: "",
        publicEmail: "",
        timezone: clinic.timezone,
      },
      practitioner: { publicName: "Synthetic doctor", publicNameAr: "" },
      startsAt: start,
      endsAt: start + 1800000,
      kind: "clinic",
      status: "scheduled",
      practitionerAvailable: true,
      checkedInAt: null,
      arrivalRequestedAt: null,
    },
    patient: {
      name: "Synthetic Patient",
      phone: "+12025550100",
      email: "patient@example.invalid",
    },
    canManageConsultation: false,
  };
  const office: OfficeAppointment = {
    id: "33333333-3333-4333-8333-333333333333",
    slotId,
    clinicId: 7,
    contact: { name: "Walk-in Patient", phone: "+12025550101" },
    source: "walk_in",
    practitioner: patient.appointment.practitioner,
    startsAt: start,
    endsAt: start + 1800000,
    timezone: clinic.timezone,
    status: "checked_in",
    bookingConfirmedAt: start,
    checkedInAt: start,
    canManageConsultation: false,
  };
  const data: DeskLoad = {
    patients: { appointments: [patient], nextAfter: null },
    manual: { appointments: [], nextAfter: null },
    available: {
      slots: [
        {
          id: slotId,
          startsAt: start,
          endsAt: start + 1800000,
          kind: "clinic",
          publicName: "Synthetic doctor",
          publicNameAr: "",
          status: "booked",
          practitionerId: 9,
        },
      ],
      nextAfter: null,
    },
    live: {
      queue: {
        clinicDay: day,
        waiting: 0,
        inConsultation: 0,
        generatedAt: Date.now(),
        refreshAfterSeconds: 15,
      },
      arrivalRequests: 0,
      appointments: [],
      officeAppointments: [],
      nextAfter: null,
      queuePolicy: "managed",
      queueRevision: 1,
    },
  };
  const client: OfficeGateway = {
    load: vi.fn(async () => data),
    lookup: vi.fn(async () => ({
      appointments: [patient],
      officeAppointments: [],
      truncated: false,
    })),
    moreSlots: vi.fn(async () => data.available),
    create: vi.fn(async () => office),
    act: vi.fn(async () => patient),
    policy: vi.fn(async () => ({
      policy: "managed" as const,
      revision: 2,
      canEdit: true,
    })),
    next: vi.fn(async () => data.live),
  };
  const mount = (extra: Partial<Parameters<typeof OfficeDesk>[0]> = {}) =>
    render(
      <OfficeDesk
        auth={{} as AuthGateway}
        uid="synthetic"
        clinic={clinic}
        language="en"
        client={client}
        {...extra}
      />,
    );
  return { mount, client, data, patient, office };
}
describe("reviewed office workflow", () => {
  it("requires a deliberate reviewed replacement with canonical private contact", async () => {
    const f = fixture();
    f.mount();
    await screen.findByText("Synthetic Patient");
    await userEvent.click(screen.getByText("Add an appointment or walk-in"));
    await userEvent.type(
      screen.getByLabelText("Name · required"),
      "Walk-in Patient",
    );
    await userEvent.type(
      screen.getByLabelText("Phone · required"),
      "+١٢٠٢٥٥٥٠١٠١",
    );
    await userEvent.selectOptions(screen.getByLabelText("Clinic time"), slotId);
    await userEvent.click(
      screen.getByLabelText("Patient is physically here (walk-in)"),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Review appointment" }),
    );
    expect(f.client.create).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Apply reviewed action" }),
    );
    expect(f.client.create).not.toHaveBeenCalled();
    await userEvent.click(screen.getByLabelText(/I reviewed the replacement/));
    await userEvent.click(
      screen.getByRole("button", { name: "Apply reviewed action" }),
    );
    await waitFor(() => expect(f.client.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(f.client.create).mock.calls[0][0]).toMatchObject({
      contact: { name: "Walk-in Patient", phone: "+12025550101" },
      confirmPresent: true,
      replacement: {
        source: "patient",
        appointmentId: id,
        confirmReplacement: true,
        confirmPhoneFollowUp: true,
      },
    });
  });
  it("arrival needs the supplied matching phone and presence; confirming ahead is a separate command", async () => {
    const f = fixture();
    f.mount();
    await screen.findByText("Synthetic Patient");
    await userEvent.click(
      screen.getByRole("button", { name: "Confirm booking ahead" }),
    );
    expect(f.client.act).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Apply reviewed action" }),
    );
    await waitFor(() => expect(f.client.act).toHaveBeenCalledTimes(1));
    expect(vi.mocked(f.client.act).mock.calls[0].slice(0, 3)).toEqual([
      "patient",
      id,
      "confirm",
    ]);
    await screen.findByRole("button", { name: "Confirm arrival by phone" });
    await userEvent.click(
      screen.getByRole("button", { name: "Confirm arrival by phone" }),
    );
    await userEvent.click(
      screen.getByLabelText("This patient is physically at the clinic."),
    );
    await userEvent.type(
      screen.getByLabelText("Patient phone with country code"),
      "+12025550999",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Apply reviewed action" }),
    );
    expect(f.client.act).toHaveBeenCalledTimes(1);
    await userEvent.clear(
      screen.getByLabelText("Patient phone with country code"),
    );
    await userEvent.type(
      screen.getByLabelText("Patient phone with country code"),
      "+١٢٠٢٥٥٥٠١٠٠",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Apply reviewed action" }),
    );
    await waitFor(() => expect(f.client.act).toHaveBeenCalledTimes(2));
    expect(vi.mocked(f.client.act).mock.calls[1][4]).toBe("+12025550100");
  });
  it("phone search retains read results without reporting a saved mutation", async () => {
    const f = fixture();
    f.data.patients.appointments = [];
    f.mount();
    await screen.findByText("No matching appointments.");
    await userEvent.type(
      screen.getByLabelText("Find patient by phone"),
      "+١٢٠٢٥٥٥٠١٠٠",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Find bookings" }),
    );
    await screen.findByText("Synthetic Patient");
    expect(f.client.lookup).toHaveBeenCalledWith(
      "+12025550100",
      expect.any(AbortSignal),
    );
    expect(f.client.act).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Saved\./)).not.toBeInTheDocument();
  });
  it("assistants can choose the next present patient but only owners see policy editing", async () => {
    const f = fixture();
    f.data.live.officeAppointments = [f.office];
    f.data.live.queue.waiting = 1;
    f.mount({ queueFirst: true });
    await screen.findByText("Walk-in Patient");
    expect(
      screen.queryByLabelText("Clinic queue policy"),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Move next" }));
    expect(f.client.next).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Apply reviewed action" }),
    );
    await waitFor(() =>
      expect(f.client.next).toHaveBeenCalledWith(
        "office",
        f.office.id,
        1,
        expect.any(String),
        expect.any(AbortSignal),
      ),
    );
  });
  it("clears reviewed contacts when a refresh revokes access", async () => {
    const f = fixture();
    f.mount();
    await screen.findByText("Synthetic Patient");
    await userEvent.click(
      screen.getByRole("button", { name: "Confirm booking ahead" }),
    );
    vi.mocked(f.client.load).mockRejectedValue({ response: { status: 403 } });
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText(/Clinic access changed/);
    expect(screen.queryByText("Synthetic Patient")).not.toBeInTheDocument();
    expect(screen.queryByText("+12025550100")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Apply reviewed action" }),
    ).not.toBeInTheDocument();
  });
  it("collects missing legacy contact at arrival without changing global profile", async () => {
    const f = fixture();
    f.patient.patient.name = "";
    f.patient.patient.phone = "";
    f.mount();
    await screen.findByRole("button", { name: "Confirm arrival by phone" });
    await userEvent.click(
      screen.getByRole("button", { name: "Confirm arrival by phone" }),
    );
    await userEvent.type(
      screen.getByLabelText("Patient name (required)"),
      "Legacy Desk Name",
    );
    await userEvent.type(
      screen.getByLabelText("Patient phone with country code"),
      "+١٢٠٢٥٥٥٠١٢٥",
    );
    await userEvent.click(
      screen.getByLabelText("This patient is physically at the clinic."),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Apply reviewed action" }),
    );
    await waitFor(() => expect(f.client.act).toHaveBeenCalledTimes(1));
    expect(vi.mocked(f.client.act).mock.calls[0].slice(4, 7)).toEqual([
      "+12025550125",
      expect.any(AbortSignal),
      "Legacy Desk Name",
    ]);
  });
});
