import { it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppointmentsPanel } from "./AppointmentsPanel";
import { auth, client, appointment, profiles } from "./fixtures.test-support";
it("cancels only after confirmation, retains the record and blocks duplicate submissions", async () => {
  let finish!: (value: typeof appointment) => void;
  const cancel = vi.fn(
    () =>
      new Promise<typeof appointment>((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <AppointmentsPanel
      auth={auth}
      profileClient={profiles}
      uid="patient"
      language="en"
      client={{ ...client, cancel }}
    />,
  );
  await screen.findByText("Synthetic public clinic");
  await userEvent.click(
    screen.getByRole("button", { name: "Cancel appointment" }),
  );
  expect(cancel).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "Keep appointment" }),
  );
  expect(cancel).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "Cancel appointment" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Yes, cancel appointment" }),
  );
  expect(
    screen.getByRole("button", { name: "Yes, cancel appointment" }),
  ).toBeDisabled();
  await act(async () => finish({ ...appointment, status: "cancelled" }));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("Appointment cancelled.")).toBeInTheDocument();
  expect(screen.getByText("Synthetic public clinic")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Cancel appointment" }),
  ).not.toBeInTheDocument();
});
it("keeps existing appointments when pagination fails and retries the same cursor without duplicates", async () => {
  const list = vi
    .fn()
    .mockResolvedValueOnce({
      appointments: [appointment],
      nextAfter: "synthetic-cursor",
    })
    .mockRejectedValueOnce(Error("PRIVATE provider detail"))
    .mockResolvedValueOnce({
      appointments: [
        appointment,
        { ...appointment, id: "22222222-2222-4222-8222-222222222222" },
      ],
      nextAfter: null,
    });
  render(
    <AppointmentsPanel
      auth={auth}
      profileClient={profiles}
      uid="patient"
      language="en"
      client={{ ...client, list }}
    />,
  );
  await screen.findByText("Synthetic public clinic");
  await userEvent.click(
    screen.getByRole("button", { name: "Show more appointments" }),
  );
  await screen.findByRole("alert");
  expect(screen.getByText("Synthetic public clinic")).toBeInTheDocument();
  expect(screen.queryByText(/PRIVATE provider/)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findAllByText("Synthetic public clinic")).toHaveLength(2);
  expect(list.mock.calls.map((call) => call[0])).toEqual([
    undefined,
    "synthetic-cursor",
    "synthetic-cursor",
  ]);
});
it("does not offer cancellation for completed or consulting appointments", async () => {
  render(
    <AppointmentsPanel
      auth={auth}
      profileClient={profiles}
      uid="patient"
      language="ar"
      client={{
        ...client,
        list: async () => ({
          appointments: [{ ...appointment, status: "in_consultation" }],
          nextAfter: null,
        }),
      }}
    />,
  );
  await screen.findByText("عيادة تجريبية");
  expect(
    screen.queryByRole("button", { name: "إلغاء الموعد" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("الاستشارة جارية")).toBeInTheDocument();
});

it("requests arrival only after explicit confirmation and keeps scheduled until reception checks in", async () => {
  const current = {
    ...appointment,
    startsAt: Date.now(),
    endsAt: Date.now() + 1800000,
  };
  const arrive = vi.fn(async () => ({
    ...current,
    arrivalRequestedAt: current.startsAt,
    checkedInAt: null,
  }));
  render(
    <AppointmentsPanel
      auth={auth}
      uid="patient"
      language="en"
      profileClient={profiles}
      client={{
        ...client,
        list: async () => ({ appointments: [current], nextAfter: null }),
        arrive,
      }}
    />,
  );
  await screen.findByText("Synthetic public clinic");
  await userEvent.click(
    screen.getByRole("button", { name: "I'm at the clinic" }),
  );
  expect(arrive).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Not yet" }));
  expect(arrive).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "I'm at the clinic" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Send arrival request" }),
  );
  expect(
    await screen.findByText(
      "Arrival sent to reception. Please wait for reception to confirm check-in.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("Booked", { exact: true })).toBeInTheDocument();
  expect(
    screen.queryByText("Checked in", { exact: true }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "I'm at the clinic" }),
  ).not.toBeInTheDocument();
  expect(arrive).toHaveBeenCalledTimes(1);
});
it("retains the request confirmation on failure and never marks a cancelled response as arrived", async () => {
  const current = {
    ...appointment,
    startsAt: Date.now(),
    endsAt: Date.now() + 1800000,
  };
  const arrive = vi
    .fn()
    .mockRejectedValueOnce(Error("PRIVATE provider message"))
    .mockResolvedValueOnce({
      ...current,
      status: "cancelled",
      arrivalRequestedAt: current.startsAt,
    });
  render(
    <AppointmentsPanel
      auth={auth}
      uid="patient"
      language="en"
      profileClient={profiles}
      client={{
        ...client,
        list: async () => ({ appointments: [current], nextAfter: null }),
        arrive,
      }}
    />,
  );
  await screen.findByText("Synthetic public clinic");
  await userEvent.click(
    screen.getByRole("button", { name: "I'm at the clinic" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Send arrival request" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "could not confirm",
  );
  expect(screen.queryByText(/PRIVATE provider/)).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Send arrival request" }),
  );
  expect(
    await screen.findByText(
      "Your appointment has changed. Review its current status or contact the clinic.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("Cancelled", { exact: true })).toBeInTheDocument();
  expect(screen.queryByText(/Arrival sent/)).not.toBeInTheDocument();
});
it("shows a handover explanation instead of an arrival action for a removed clinician", async () => {
  render(
    <AppointmentsPanel
      auth={auth}
      uid="patient"
      language="ar"
      profileClient={profiles}
      client={{
        ...client,
        list: async () => ({
          appointments: [
            {
              ...appointment,
              startsAt: Date.now(),
              practitionerAvailable: false,
            },
          ],
          nextAfter: null,
        }),
      }}
    />,
  );
  expect(
    await screen.findByText(
      "لم يعد هذا الممارس مُعيّنًا للموعد. تواصل مع العيادة لتأكيد موعدك.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "أنا في العيادة" }),
  ).not.toBeInTheDocument();
});
