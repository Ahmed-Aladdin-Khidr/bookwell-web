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
