import { it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  NotificationContextGateway,
  NotificationAppointmentContext,
} from "../data/context-gateway";
import { NotificationPanel } from "./NotificationPanel";
import { NotificationContextPanel } from "./NotificationContextPanel";
import { gateway, item } from "./fixtures.test-support";
import {
  appointment,
  auth,
  profiles,
} from "../../appointments/presentation/fixtures.test-support";
const context: NotificationAppointmentContext = {
  view: "staff",
  loadedAt: 1800000000000,
  record: {
    appointment: {
      ...appointment,
      id: item.appointmentId,
      clinic: { ...appointment.clinic, clinicId: 9 },
    },
    patient: {
      name: "PRIVATE current patient",
      email: "private@example.invalid",
      phone: "+20123456789",
    },
    canManageConsultation: true,
  },
  clinic: {
    clinicId: 9,
    name: "PRIVATE clinic",
    slug: appointment.clinic.slug,
    timezone: "Africa/Cairo",
    role: "practitioner",
    isOwner: false,
  },
};
it("opens authorized current details only on click and does not silently acknowledge the update", async () => {
  const inbox = gateway(),
    read = vi.spyOn(inbox, "read"),
    open = vi.fn<NotificationContextGateway["open"]>(async () => context);
  render(
    <NotificationPanel
      auth={auth}
      uid="user"
      language="en"
      client={inbox}
      profileClient={profiles}
      contextClient={{ open }}
    />,
  );
  await screen.findByText("PRIVATE clinic");
  expect(open).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "View current appointment" }),
  );
  await screen.findByText("PRIVATE current patient");
  expect(open).toHaveBeenCalledWith(
    { appointmentId: item.appointmentId, clinicId: 9 },
    expect.any(AbortSignal),
  );
  expect(read).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "Close appointment details" }),
  );
  expect(screen.queryByText("PRIVATE current patient")).not.toBeInTheDocument();
});
it("clears loaded contact details on a new permission failure and notifies the owning inbox", async () => {
  const unavailable = vi.fn(),
    client = {
      open: vi.fn<NotificationContextGateway["open"]>(async () => context),
    };
  const view = render(
    <NotificationContextPanel
      auth={auth}
      uid="user"
      language="en"
      target={{ appointmentId: item.appointmentId, clinicId: 9 }}
      client={client}
      onUnavailable={unavailable}
    />,
  );
  await screen.findByText("PRIVATE current patient");
  client.open.mockRejectedValueOnce({ response: { status: 403 } });
  await userEvent.click(
    screen.getByRole("button", { name: "Refresh appointment details" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByText("PRIVATE current patient"),
    ).not.toBeInTheDocument(),
  );
  await waitFor(() => expect(unavailable).toHaveBeenCalledTimes(1));
});
it("identity-scoped appointment context cannot display a late previous response", async () => {
  let resolve!: (result: NotificationAppointmentContext) => void;
  const old = {
      open: () =>
        new Promise<NotificationAppointmentContext>((done) => {
          resolve = done;
        }),
    },
    next = {
      open: async () => {
        throw { response: { status: 404 } };
      },
    };
  const view = render(
    <NotificationContextPanel
      auth={auth}
      uid="old"
      language="en"
      target={{ appointmentId: item.appointmentId, clinicId: 9 }}
      client={old}
      onUnavailable={() => {}}
    />,
  );
  view.rerender(
    <NotificationContextPanel
      auth={auth}
      uid="new"
      language="ar"
      target={{ appointmentId: item.appointmentId, clinicId: 9 }}
      client={next}
      onUnavailable={() => {}}
    />,
  );
  resolve(context);
  await waitFor(() =>
    expect(
      screen.queryByText("PRIVATE current patient"),
    ).not.toBeInTheDocument(),
  );
});
