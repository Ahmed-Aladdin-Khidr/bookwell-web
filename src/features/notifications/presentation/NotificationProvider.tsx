import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { accountGateway } from "../../../core/api/account";
import { useForegroundPolling } from "../../../core/polling/use-foreground-polling";
import { notificationGateway } from "../data/gateway";
const policy = {
  screen: "notifications",
  initialAction: "refresh_notifications",
  refreshAction: "refresh_notifications",
  intervalMs: 30000,
} as const;
type Summary = {
  count: number | null;
  stale: boolean;
  refresh: () => void;
  blockAccess: () => void;
};
const NotificationContext = createContext<Summary | null>(null);
export const useNotificationSummary = () => useContext(NotificationContext);
export function NotificationProvider({
  auth,
  uid,
  children,
}: {
  auth: AuthGateway | null;
  uid: string | null;
  children: ReactNode;
}) {
  return auth && uid ? (
    <SummaryProvider key={uid} auth={auth} uid={uid}>
      {children}
    </SummaryProvider>
  ) : (
    children
  );
}
function SummaryProvider({
  auth,
  uid,
  children,
}: {
  auth: AuthGateway;
  uid: string;
  children: ReactNode;
}) {
  const client = useMemo(() => notificationGateway(auth, uid), [auth, uid]),
    profile = useMemo(() => accountGateway(auth, uid), [auth, uid]),
    prepared = useRef(false);
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!prepared.current) {
        await profile.load(signal);
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        prepared.current = true;
      }
      return client.summary(signal);
    },
    [client, profile],
  );
  const state = useForegroundPolling(policy, uid, load);
  const count = state.data?.unreadCount ?? null,
    stale = state.failure !== null;
  const value = useMemo(
    () => ({
      count,
      stale,
      refresh: state.refreshAfterChange,
      blockAccess: state.blockAccess,
    }),
    [count, stale, state.refreshAfterChange, state.blockAccess],
  );
  return <NotificationContext value={value}>{children}</NotificationContext>;
}
export function NotificationNavButton({
  language,
  selected,
  onClick,
}: {
  language: Language;
  selected: boolean;
  onClick: () => void;
}) {
  const summary = useNotificationSummary(),
    ar = language === "ar";
  const count = summary?.count ?? 0;
  return (
    <button
      className="secondary notification-nav"
      type="button"
      aria-pressed={selected}
      onClick={onClick}
    >
      <span className="nav-long">{ar ? "الإشعارات" : "Notifications"}</span>
      <span className="nav-short" aria-hidden="true">
        {ar ? "تنبيهات" : "Alerts"}
      </span>
      {count > 0 && (
        <span
          className="notification-badge"
          aria-label={ar ? `${count} غير مقروءة` : `${count} unread`}
        >
          {new Intl.NumberFormat(language, {
            notation: count >= 1000 ? "compact" : "standard",
            maximumFractionDigits: 0,
          }).format(count)}
        </span>
      )}
      {summary?.stale && count > 0 && (
        <span className="sr-only">
          {ar ? "قد لا يكون العدد محدثًا" : "Count may be out of date"}
        </span>
      )}
    </button>
  );
}
