import { it, expect, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  ClinicMembership,
  StaffAppointment,
} from "@aladdin/bookwell-contract/client";
import { ReceptionPanel } from "./ReceptionPanel";
import type { ReceptionGateway } from "../data/gateway";
import { appointment } from "../../appointments/presentation/fixtures.test-support";
const clinic: ClinicMembership = {
  clinicId: 7,
  name: "Private synthetic clinic",
  slug: appointment.clinic.slug,
  timezone: "Africa/Cairo",
  role: "receptionist",
  isOwner: false,
};
const record = (): StaffAppointment => ({
  appointment: {
    ...appointment,
    startsAt: Date.now(),
    endsAt: Date.now() + 1800000,
    arrivalRequestedAt: Date.now(),
    checkedInAt: null,
  },
  patient: {
    name: "PRIVATE synthetic patient",
    email: "patient@example.invalid",
    phone: "+20123456789",
  },
});
const gateway = (item = record()): ReceptionGateway => ({
  list: async () => ({ appointments: [item], nextAfter: null }),
  checkIn: async () => ({
    ...item,
    appointment: {
      ...item.appointment,
      status: "checked_in",
      checkedInAt: Date.now(),
    },
  }),
});
it("requires staff presence verification, retains retry state and marks check-in only after the API confirms", async () => {
  const item = record(),
    checkIn = vi
      .fn()
      .mockRejectedValueOnce(Error("PRIVATE provider error"))
      .mockResolvedValueOnce({
        ...item,
        appointment: {
          ...item.appointment,
          status: "checked_in",
          checkedInAt: Date.now(),
        },
      });
  render(
    <ReceptionPanel
      clinic={clinic}
      language="en"
      client={{ ...gateway(item), checkIn }}
    />,
  );
  await screen.findByText(item.patient.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Check in patient" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm check-in" }),
  );
  expect(checkIn).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Enter the matching patient phone",
  );
  await userEvent.type(
    screen.getByLabelText("Patient phone with country code"),
    "+20123456789",
  );
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm check-in" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "could not be confirmed",
  );
  expect(screen.queryByText("PRIVATE provider error")).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm check-in" }),
  );
  expect(await screen.findByText("Patient checked in.")).toBeInTheDocument();
  expect(screen.getByText("Checked in", { exact: true })).toBeInTheDocument();
  expect(checkIn).toHaveBeenCalledTimes(2);
  expect(checkIn.mock.calls[0][0]).toBe(7);
  expect(checkIn.mock.calls[0][1]).toBe(appointment.id);
});
it("blocks patient membership reads and gives practitioners a read-only appointment view", async () => {
  const client = {
    ...gateway(),
    list: vi.fn(gateway().list),
    checkIn: vi.fn(gateway().checkIn),
  };
  const view = render(
    <ReceptionPanel
      clinic={{ ...clinic, role: "patient" }}
      language="en"
      client={client}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "clinic access has changed",
  );
  expect(client.list).not.toHaveBeenCalled();
  view.rerender(
    <ReceptionPanel
      clinic={{ ...clinic, role: "practitioner" }}
      language="en"
      client={client}
    />,
  );
  await screen.findByText("PRIVATE synthetic patient");
  expect(
    screen.queryByRole("button", { name: "Check in patient" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/Reception confirms physical/)).toBeInTheDocument();
});
it("discards private contacts when authorization is lost during pagination", async () => {
  const item = record(),
    list = vi
      .fn()
      .mockResolvedValueOnce({
        appointments: [item],
        nextAfter: "synthetic-cursor",
      })
      .mockRejectedValueOnce({ response: { status: 403 } });
  render(
    <ReceptionPanel
      clinic={clinic}
      language="en"
      client={{ ...gateway(item), list }}
    />,
  );
  await screen.findByText(item.patient.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Show more appointments" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "clinic access has changed",
  );
  expect(screen.queryByText(item.patient.email)).not.toBeInTheDocument();
  expect(screen.queryByText(item.patient.name)).not.toBeInTheDocument();
});
it("retains selected clinic day across language changes and clears old contacts during a day change", async () => {
  const item = record(),
    client = { ...gateway(item), list: vi.fn(gateway(item).list) };
  const view = render(
    <ReceptionPanel clinic={clinic} language="en" client={client} />,
  );
  await screen.findByText(item.patient.name);
  await userEvent.clear(screen.getByLabelText("Clinic day"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Choose a valid clinic day",
  );
  expect(screen.queryByText(item.patient.name)).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Clinic day"), "2027-01-15");
  view.rerender(
    <ReceptionPanel clinic={clinic} language="ar" client={client} />,
  );
  expect(screen.getByLabelText("اليوم في العيادة")).toHaveValue("2027-01-15");
  await waitFor(() => expect(client.list).toHaveBeenCalled());
});
it("aborts pending check-in on unmount and ignores late contact responses", async () => {
  let finish!: (item: StaffAppointment) => void,
    signal: AbortSignal | undefined;
  const item = record(),
    checkIn = vi.fn((_clinicId, _appointmentId, requestSignal) => {
      signal = requestSignal;
      return new Promise<StaffAppointment>((resolve) => {
        finish = resolve;
      });
    });
  const view = render(
    <ReceptionPanel
      clinic={clinic}
      language="en"
      client={{ ...gateway(item), checkIn }}
    />,
  );
  await screen.findByText(item.patient.name);
  await userEvent.click(
    screen.getByRole("button", { name: "Check in patient" }),
  );
  await userEvent.type(
    screen.getByLabelText("Patient phone with country code"),
    "+20123456789",
  );
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm check-in" }),
  );
  view.unmount();
  expect(signal?.aborted).toBe(true);
  await act(async () => finish(item));
  expect(screen.queryByText(item.patient.email)).not.toBeInTheDocument();
});
