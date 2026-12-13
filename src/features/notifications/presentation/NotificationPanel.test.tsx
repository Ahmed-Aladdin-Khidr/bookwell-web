import { it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { InboxNotification } from "@aladdin/bookwell-contract/client";
import { NotificationPanel } from "./NotificationPanel";
import { gateway, page, item } from "./fixtures.test-support";
import {
  auth,
  profiles,
} from "../../appointments/presentation/fixtures.test-support";
import { usage, setAnalyticsPreference } from "../../../core/analytics/browser";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("does not acknowledge listed updates until explicit click and refreshes persisted unread state", async () => {
  const client = gateway(),
    read = vi.spyOn(client, "read");
  render(
    <NotificationPanel
      profileClient={profiles}
      auth={auth}
      uid="user"
      language="en"
      client={client}
    />,
  );
  await screen.findByText("Physical check-in was confirmed");
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByText("PRIVATE clinic")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Mark as read" }));
  await screen.findByText("Update marked as read.");
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Mark as read" }),
    ).not.toBeInTheDocument(),
  );
  expect(read).toHaveBeenCalledExactlyOnceWith(7, expect.any(AbortSignal));
});
it("unread filtering uses server state and does not silently mark a row read", async () => {
  const client = gateway(),
    load = vi.spyOn(client, "load"),
    read = vi.spyOn(client, "read");
  render(
    <NotificationPanel
      profileClient={profiles}
      auth={auth}
      uid="user"
      language="en"
      client={client}
    />,
  );
  await screen.findByText("PRIVATE clinic");
  await userEvent.click(screen.getByRole("button", { name: "Unread only" }));
  await waitFor(() =>
    expect(load).toHaveBeenCalledWith(1, true, expect.any(AbortSignal)),
  );
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Unread only" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
it("permission failure during acknowledgement clears rows and unread counts immediately", async () => {
  const client = gateway();
  client.read = async () => {
    throw { response: { status: 403 } };
  };
  render(
    <NotificationPanel
      profileClient={profiles}
      auth={auth}
      uid="user"
      language="en"
      client={client}
    />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Mark as read" }),
  );
  await screen.findByText(
    "Your access has changed. Sign in again or check with the clinic.",
  );
  expect(screen.queryByText("PRIVATE clinic")).not.toBeInTheDocument();
  expect(screen.queryByText("Unread:")).not.toBeInTheDocument();
});
it("transient acknowledgement failure supports deliberate retry without claiming success", async () => {
  const client = gateway(),
    realRead = client.read;
  client.read = vi
    .fn()
    .mockRejectedValueOnce({ response: { status: 503 } })
    .mockImplementation(realRead);
  render(
    <NotificationPanel
      profileClient={profiles}
      auth={auth}
      uid="user"
      language="en"
      client={client}
    />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Mark as read" }),
  );
  await screen.findByText(
    "This update could not be marked as read. Please refresh and try again.",
  );
  expect(screen.queryByText("Update marked as read.")).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Mark as read" })).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole("button", { name: "Mark as read" }));
  await screen.findByText("Update marked as read.");
});
it("identity change drops pending private responses and resets language/filter state safely", async () => {
  let resolve!: (value: typeof page) => void;
  const old = gateway();
  old.load = () =>
    new Promise((done) => {
      resolve = done;
    });
  const view = render(
    <NotificationPanel
      profileClient={profiles}
      auth={auth}
      uid="old"
      language="en"
      client={old}
    />,
  );
  await waitFor(() => expect(typeof resolve).toBe("function"));
  view.rerender(
    <NotificationPanel
      profileClient={profiles}
      auth={auth}
      uid="new"
      language="ar"
      client={{
        ...gateway(),
        load: async () => ({ ...page, notifications: [], unreadCount: 0 }),
      }}
    />,
  );
  await screen.findByText("لا توجد تحديثات جديدة.");
  resolve(page);
  await waitFor(() =>
    expect(screen.queryByText("PRIVATE clinic")).not.toBeInTheDocument(),
  );
});
it("notification telemetry stays categorical and opt-out suppresses pending read outcomes", async () => {
  Object.defineProperty(window, "doNotTrack", {
    configurable: true,
    value: "0",
  });
  setAnalyticsPreference(true);
  const track = vi.spyOn(usage, "track");
  const sent = vi.fn(async () =>
    Response.json({ accepted: true }, { status: 202 }),
  );
  vi.stubGlobal("fetch", sent);
  let resolve!: (value: InboxNotification) => void;
  const client = gateway();
  client.read = () =>
    new Promise((done) => {
      resolve = done;
    });
  render(
    <NotificationPanel
      profileClient={profiles}
      auth={auth}
      uid="PRIVATE-user"
      language="en"
      client={client}
    />,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Mark as read" }),
  );
  expect(
    track.mock.calls.some(
      ([event, screen, details]) =>
        event === "action_attempt" &&
        screen === "notifications" &&
        details?.action === "read_notification",
    ),
  ).toBe(true);
  const encoded = JSON.stringify(track.mock.calls);
  for (const value of ["PRIVATE", "11111111", "patient_checked_in"])
    expect(encoded).not.toContain(value);
  await usage.flush();
  expect(sent).toHaveBeenCalled();
  setAnalyticsPreference(false);
  const before = sent.mock.calls.length;
  resolve({ ...item, readAt: 1800000000100 });
  await screen.findByText("Update marked as read.");
  await usage.flush();
  expect(sent.mock.calls.length).toBe(before);
});

for (const language of ["en", "ar"] as const) {
  for (const [kind, en, ar] of [
    [
      "video_requested",
      "A patient requested a video consultation",
      "طلب مريض استشارة فيديو",
    ],
    [
      "video_admitted",
      "You can join your video consultation",
      "يمكنك الانضمام إلى استشارة الفيديو",
    ],
  ] as const) {
    it(`renders ${kind} in ${language} without treating delivery as a read or media consent`, async () => {
      const client = gateway();
      client.load = async () => ({
        ...page,
        notifications: [{ ...item, kind }],
      });
      const read = vi
        .spyOn(client, "read")
        .mockResolvedValue({ ...item, kind, readAt: 1800000000100 });
      render(
        <NotificationPanel
          profileClient={profiles}
          auth={auth}
          uid="user"
          language={language}
          client={client}
        />,
      );
      await screen.findByText(language === "ar" ? ar : en);
      expect(read).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("button", {
          name: /join consultation|انضم إلى الاستشارة/i,
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", {
          name:
            language === "ar"
              ? "عرض الموعد الحالي"
              : "View current appointment",
        }),
      ).toBeVisible();
      await userEvent.click(
        screen.getByRole("button", {
          name: language === "ar" ? "تحديد كمقروء" : "Mark as read",
        }),
      );
      await screen.findByText(
        language === "ar"
          ? "تم تحديد التحديث كمقروء."
          : "Update marked as read.",
      );
      expect(read).toHaveBeenCalledExactlyOnceWith(
        item.id,
        expect.any(AbortSignal),
      );
    });
  }
}
