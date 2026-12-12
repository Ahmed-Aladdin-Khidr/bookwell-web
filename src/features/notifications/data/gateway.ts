import {
  NotificationsApi,
  type NotificationPage,
  type InboxNotification,
} from "@aladdin/bookwell-contract/client";
import validatePage from "@aladdin/bookwell-contract/validators/notification-page";
import validateItem from "@aladdin/bookwell-contract/validators/inbox-notification";
import { privateConfiguration } from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
export type InboxWindow = NotificationPage;
export type NotificationSummary = { unreadCount: number; generatedAt: number };
export type NotificationGateway = {
  summary: (signal: AbortSignal) => Promise<NotificationSummary>;
  load: (
    pages: number,
    unreadOnly: boolean,
    signal: AbortSignal,
  ) => Promise<InboxWindow>;
  read: (id: number, signal: AbortSignal) => Promise<InboxNotification>;
};
export function notificationGateway(
  auth: AuthGateway,
  uid: string,
): NotificationGateway {
  const api = new NotificationsApi(privateConfiguration(auth, uid));
  return {
    async summary(signal) {
      const result = await api.getMyNotifications(
        { limit: 1, unreadOnly: true },
        { signal },
      );
      if (!validatePage(result)) throw Error("invalid_notification_response");
      return {
        unreadCount: result.unreadCount,
        generatedAt: result.generatedAt,
      };
    },
    async load(pages, unreadOnly, signal) {
      if (!Number.isSafeInteger(pages) || pages < 1)
        throw Error("invalid_page_count");
      const items = new Map<number, InboxNotification>();
      let result: NotificationPage | undefined, after: string | undefined;
      for (let page = 0; page < pages; page++) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        result = await api.getMyNotifications(
          { limit: 20, unreadOnly, after },
          { signal },
        );
        if (!validatePage(result)) throw Error("invalid_notification_response");
        for (const item of result.notifications) items.set(item.id, item);
        if (!result.nextAfter) break;
        if (after === result.nextAfter)
          throw Error("invalid_notification_cursor");
        after = result.nextAfter;
      }
      return { ...result!, notifications: [...items.values()] };
    },
    async read(notificationId, signal) {
      const result = await api.markMyNotificationRead(
        { notificationId, notificationRead: { confirmRead: true } },
        { signal },
      );
      if (
        !validateItem(result) ||
        result.id !== notificationId ||
        result.readAt === null
      )
        throw Error("invalid_notification_acknowledgement");
      return result;
    },
  };
}
