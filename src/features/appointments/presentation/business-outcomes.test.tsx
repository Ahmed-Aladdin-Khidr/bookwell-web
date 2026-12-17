import { it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { usage } from "../../../core/analytics/browser";
import { BookingPanel } from "./BookingPanel";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { ReceptionPanel } from "../../reception/presentation/ReceptionPanel";
import {
  auth,
  client,
  profiles,
  selection,
  appointment,
} from "./fixtures.test-support";
afterEach(() => vi.restoreAllMocks());
function tracking() {
  return vi.spyOn(usage, "track").mockImplementation(() => {});
}
function conflict(track: ReturnType<typeof tracking>, action: string) {
  const calls = track.mock.calls.filter((call) => call[2]?.action === action);
  expect(
    calls.some(
      (call) => call[0] === "action_failure" && call[2]?.outcome === "conflict",
    ),
  ).toBe(true);
  expect(calls.some((call) => call[0] === "action_success")).toBe(false);
  for (const privateValue of [
    appointment.id,
    appointment.clinic.slug,
    "Synthetic patient",
    "synthetic@example.invalid",
  ])
    expect(JSON.stringify(track.mock.calls)).not.toContain(privateValue);
}
it("a successful HTTP cancelled booking replay is a business conflict, not a new booking success", async () => {
  const track = tracking();
  render(
    <BookingPanel
      auth={auth}
      uid="patient"
      language="en"
      selection={selection}
      onDismiss={() => {}}
      profileClient={profiles}
      client={{
        ...client,
        book: async () => ({ ...appointment, status: "cancelled" }),
      }}
    />,
  );
  await screen.findByLabelText("Full name");
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm appointment" }),
  );
  await screen.findByText(
    "This booking was already cancelled. Choose a new time to book again.",
  );
  conflict(track, "book_appointment");
});
it("an arrival response without a persisted arrival timestamp cannot count as an arrival success", async () => {
  const track = tracking(),
    current = {
      ...appointment,
      startsAt: Date.now(),
      endsAt: Date.now() + 1800000,
    };
  render(
    <AppointmentsPanel
      auth={auth}
      uid="patient"
      language="en"
      profileClient={profiles}
      client={{
        ...client,
        list: async () => ({ appointments: [current], nextAfter: null }),
        arrive: async () => ({ ...current, arrivalRequestedAt: null }),
      }}
    />,
  );
  await screen.findByText(current.clinic.name);
  await userEvent.click(
    screen.getByRole("button", { name: "I'm at the clinic" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Send arrival request" }),
  );
  await screen.findByText(
    "Your appointment has changed. Review its current status or contact the clinic.",
  );
  conflict(track, "request_arrival");
});
it("a cancellation response with a different terminal status neither claims cancellation nor counts success", async () => {
  const track = tracking();
  render(
    <AppointmentsPanel
      auth={auth}
      uid="patient"
      language="en"
      profileClient={profiles}
      client={{
        ...client,
        cancel: async () => ({ ...appointment, status: "completed" }),
      }}
    />,
  );
  await screen.findByText(appointment.clinic.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Cancel appointment" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Yes, cancel appointment" }),
  );
  await screen.findByText(
    "Your appointment has changed. Review its current status or contact the clinic.",
  );
  expect(screen.queryByText("Appointment cancelled.")).not.toBeInTheDocument();
  conflict(track, "cancel_appointment");
});
it("a changed staff confirmation response cannot count as a check-in success", async () => {
  const track = tracking(),
    item = {
      appointment: {
        ...appointment,
        startsAt: Date.now(),
        endsAt: Date.now() + 1800000,
      },
      patient: {
        name: "PRIVATE synthetic patient",
        email: "patient@example.invalid",
        phone: "+12025550100",
      },
    };
  render(
    <ReceptionPanel
      language="en"
      clinic={{
        clinicId: 7,
        name: "Synthetic clinic",
        slug: appointment.clinic.slug,
        timezone: "Africa/Cairo",
        role: "receptionist",
        isOwner: false,
      }}
      client={{
        list: async () => ({ appointments: [item], nextAfter: null }),
        checkIn: async () => ({
          ...item,
          appointment: {
            ...item.appointment,
            status: "cancelled",
            checkedInAt: null,
          },
        }),
      }}
    />,
  );
  await screen.findByText(item.patient.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Check in patient" }),
  );
  await userEvent.type(
    screen.getByLabelText("Patient phone with country code"),
    "+12025550100",
  );
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm check-in" }),
  );
  await screen.findByText(/appointment has changed/i);
  conflict(track, "confirm_arrival");
});
