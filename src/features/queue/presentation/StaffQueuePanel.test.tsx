import { it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  ClinicMembership,
  StaffAppointment,
} from "@aladdin/bookwell-contract/client";
import { StaffQueuePanel } from "./StaffQueuePanel";
import type { StaffQueueGateway } from "../data/staff-gateway";
import {
  appointment,
  auth,
} from "../../appointments/presentation/fixtures.test-support";
const clinic: ClinicMembership = {
  clinicId: 7,
  name: "Synthetic clinic",
  slug: appointment.clinic.slug,
  timezone: "Africa/Cairo",
  role: "receptionist",
  isOwner: false,
};
function record(
  status: StaffAppointment["appointment"]["status"] = "scheduled",
  canManageConsultation = false,
): StaffAppointment {
  return {
    appointment: {
      ...appointment,
      status,
      startsAt: Date.now(),
      endsAt: Date.now() + 1800000,
      arrivalRequestedAt: Date.now(),
      checkedInAt: status === "scheduled" ? null : Date.now(),
    },
    patient: {
      name: "PRIVATE patient",
      email: "private@example.invalid",
      phone: "+12025550100",
    },
    canManageConsultation,
  };
}
function gateway(row: StaffAppointment): StaffQueueGateway {
  return {
    load: vi.fn<StaffQueueGateway["load"]>(async () => ({
      queue: {
        clinicDay: "2026-12-13",
        waiting: row.appointment.status === "checked_in" ? 1 : 0,
        inConsultation: 0,
        generatedAt: Date.now(),
        refreshAfterSeconds: 15,
      },
      arrivalRequests: row.appointment.status === "scheduled" ? 1 : 0,
      appointments: [row],
      nextAfter: null,
    })),
    act: vi.fn<StaffQueueGateway["act"]>(async (action) => ({
      ...row,
      appointment: {
        ...row.appointment,
        status:
          action === "confirm_arrival"
            ? "checked_in"
            : action === "start_consultation"
              ? "in_consultation"
              : "completed",
        checkedInAt: Date.now(),
      },
    })),
  };
}
afterEach(() => vi.restoreAllMocks());
it("requires explicit physical presence confirmation and refreshes the staff snapshot after check-in", async () => {
  const client = gateway(record());
  render(
    <StaffQueuePanel
      auth={auth}
      uid="staff"
      clinic={clinic}
      language="en"
      client={client}
    />,
  );
  await screen.findByText("PRIVATE patient");
  await userEvent.click(
    screen.getByRole("button", { name: "Check in patient" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(client.act).not.toHaveBeenCalled();
  await userEvent.type(
    screen.getByLabelText("Patient phone with country code"),
    "+12025550100",
  );
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await screen.findByText("The appointment was updated.");
  expect(client.act).toHaveBeenCalledWith(
    "confirm_arrival",
    appointment.id,
    expect.any(AbortSignal),
    "+12025550100",
  );
  expect(client.load).toHaveBeenCalledTimes(2);
});
it("requires assigned clinical capability and treats a changed replay as conflict, not successful start", async () => {
  const client = gateway(record("checked_in", true));
  client.act = vi.fn(async () => record("completed", true));
  render(
    <StaffQueuePanel
      auth={auth}
      uid="doc"
      clinic={{ ...clinic, role: "practitioner" }}
      language="en"
      client={client}
    />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Start consultation" }),
  );
  expect(
    screen.getByText(
      "Confirm that you are starting this patient’s consultation.",
    ),
  ).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await screen.findByText(
    "This appointment has changed. Review the refreshed queue before continuing.",
  );
  expect(
    screen.queryByText("The appointment was updated."),
  ).not.toBeInTheDocument();
});
it("owner visibility alone does not expose clinical transition buttons", async () => {
  render(
    <StaffQueuePanel
      auth={auth}
      uid="owner"
      clinic={{ ...clinic, isOwner: true, role: "practitioner" }}
      language="en"
      client={gateway(record("checked_in", false))}
    />,
  );
  await screen.findByText("PRIVATE patient");
  expect(
    screen.queryByRole("button", { name: "Start consultation" }),
  ).not.toBeInTheDocument();
});
it("clears contacts and confirmations after a permission failure", async () => {
  const client = gateway(record());
  vi.mocked(client.load).mockRejectedValueOnce({ response: { status: 403 } });
  render(
    <StaffQueuePanel
      auth={auth}
      uid="staff"
      clinic={clinic}
      language="en"
      client={client}
    />,
  );
  await screen.findByText(
    "Your access has changed. Sign in again or check with the clinic.",
  );
  expect(screen.queryByText("PRIVATE patient")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Check in patient" }),
  ).not.toBeInTheDocument();
});
it("remounts private state on identity change and ignores the old response", async () => {
  let resolve!: (value: Awaited<ReturnType<StaffQueueGateway["load"]>>) => void;
  const first = gateway(record()),
    second = gateway(record());
  first.load = vi.fn<StaffQueueGateway["load"]>(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const view = render(
    <StaffQueuePanel
      auth={auth}
      uid="old"
      clinic={clinic}
      language="en"
      client={first}
    />,
  );
  view.rerender(
    <StaffQueuePanel
      auth={auth}
      uid="new"
      clinic={clinic}
      language="ar"
      client={{
        ...second,
        load: async () => ({
          ...(await second.load(1, new AbortController().signal)),
          appointments: [],
        }),
      }}
    />,
  );
  await screen.findByText("لا يوجد مرضى بانتظار إجراء في العيادة.");
  resolve(await gateway(record()).load(1, new AbortController().signal));
  await waitFor(() =>
    expect(screen.queryByText("PRIVATE patient")).not.toBeInTheDocument(),
  );
});
