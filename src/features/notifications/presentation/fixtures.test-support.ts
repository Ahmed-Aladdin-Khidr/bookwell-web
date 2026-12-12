import type {
  InboxNotification,
  NotificationPage,
} from "@aladdin/bookwell-contract/client";
import type { NotificationGateway } from "../data/gateway";
export const item: InboxNotification = {
  id: 7,
  kind: "patient_checked_in",
  occurredAt: 1800000000000,
  readAt: null,
  clinic: { clinicId: 9, name: "PRIVATE clinic", nameAr: "عيادة خاصة" },
  appointmentId: "11111111-1111-4111-8111-111111111111",
};
export const page: NotificationPage = {
  notifications: [item],
  unreadCount: 1,
  nextAfter: null,
  generatedAt: 1800000000000,
  refreshAfterSeconds: 30,
};
export function gateway(): NotificationGateway {
  let current = structuredClone(page);
  return {
    summary: async () => ({
      unreadCount: current.unreadCount,
      generatedAt: current.generatedAt,
    }),
    load: async (_pages, unreadOnly) => ({
      ...current,
      notifications: current.notifications.filter(
        (item) => !unreadOnly || item.readAt === null,
      ),
    }),
    read: async (id) => {
      const updated = { ...item, id, readAt: 1800000000100 };
      current = { ...current, unreadCount: 0, notifications: [updated] };
      return updated;
    },
  };
}
