import { it, expect, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BookingPanel } from "./BookingPanel";
import {
  auth,
  selection,
  client,
  profiles,
  appointment,
  user,
} from "./fixtures.test-support";
it("requires deliberate contact consent, retains a request identity after uncertain failure and saves the profile before booking", async () => {
  const operations: string[] = [];
  const book = vi
    .fn()
    .mockImplementationOnce(async () => {
      operations.push("book");
      throw Error("PRIVATE raw network failure");
    })
    .mockImplementationOnce(async () => {
      operations.push("book");
      return appointment;
    });
  const save = vi.fn(async (input) => {
    operations.push("profile");
    return { ...user, ...input };
  });
  render(
    <BookingPanel
      auth={auth}
      uid="patient"
      language="en"
      selection={selection}
      onDismiss={() => {}}
      client={{ ...client, book }}
      profileClient={{ ...profiles, save }}
    />,
  );
  await screen.findByLabelText("Full name");
  const actor = userEvent.setup();
  await actor.click(
    screen.getByRole("button", { name: "Confirm appointment" }),
  );
  expect(book).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("approve sharing");
  await actor.clear(screen.getByLabelText("Full name"));
  await actor.type(screen.getByLabelText("Full name"), "Updated patient");
  await actor.click(screen.getByRole("checkbox"));
  await actor.click(
    screen.getByRole("button", { name: "Confirm appointment" }),
  );
  await screen.findByText(/We could not confirm/);
  expect(screen.queryByText(/PRIVATE raw/)).not.toBeInTheDocument();
  await actor.click(
    screen.getByRole("button", { name: "Confirm appointment" }),
  );
  await screen.findByRole("heading", { name: "Appointment booked" });
  expect(operations).toEqual(["profile", "book", "book"]);
  expect(save).toHaveBeenCalledTimes(1);
  expect(book.mock.calls[0][0]).toEqual(book.mock.calls[1][0]);
  expect(book.mock.calls[0][0]).toEqual({
    slotId: selection.slotId,
    patientName: "Updated patient",
    patientPhone: "+12025550100",
    confirmClinicAccess: true,
    requestId: expect.any(String),
  });
  expect(screen.getByRole("status")).toHaveTextContent(
    "Reception will confirm",
  );
});
it("does not claim a cancelled idempotent replay is a new confirmed booking", async () => {
  render(
    <BookingPanel
      auth={auth}
      uid="patient"
      language="ar"
      selection={selection}
      onDismiss={() => {}}
      client={{
        ...client,
        book: async () => ({ ...appointment, status: "cancelled" }),
      }}
      profileClient={profiles}
    />,
  );
  await screen.findByLabelText("الاسم الكامل");
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(screen.getByRole("button", { name: "تأكيد الموعد" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "تم إلغاء هذا الحجز سابقًا",
  );
  expect(
    screen.queryByRole("heading", { name: "تم حجز الموعد" }),
  ).not.toBeInTheDocument();
});
it("aborts an outstanding booking on unmount and never exposes a late response", async () => {
  let resolve!: (value: typeof appointment) => void;
  let signal: AbortSignal | undefined;
  const book = vi.fn((_input, requestSignal) => {
    signal = requestSignal;
    return new Promise<typeof appointment>((done) => {
      resolve = done;
    });
  });
  const view = render(
    <BookingPanel
      auth={auth}
      uid="patient"
      language="en"
      selection={selection}
      onDismiss={() => {}}
      client={{ ...client, book }}
      profileClient={profiles}
    />,
  );
  await screen.findByLabelText("Full name");
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(
    screen.getByRole("button", { name: "Confirm appointment" }),
  );
  expect(book).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(signal?.aborted).toBe(true);
  await act(async () => resolve(appointment));
  expect(screen.queryByText("Appointment booked")).not.toBeInTheDocument();
});
it("keeps entered details across language changes and clears consent when shared details change", async () => {
  const props = {
    auth,
    uid: "patient",
    selection,
    onDismiss: () => {},
    client,
    profileClient: profiles,
  };
  const view = render(<BookingPanel {...props} language="en" />);
  await screen.findByLabelText("Full name");
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.clear(
    screen.getByLabelText("Phone with country code (required)"),
  );
  await userEvent.type(
    screen.getByLabelText("Phone with country code (required)"),
    "123",
  );
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  view.rerender(<BookingPanel {...props} language="ar" />);
  expect(screen.getByLabelText("الهاتف برمز الدولة (مطلوب)")).toHaveValue(
    "123",
  );
  await waitFor(() =>
    expect(screen.getByLabelText("الاسم الكامل")).toHaveValue(user.name),
  );
});
