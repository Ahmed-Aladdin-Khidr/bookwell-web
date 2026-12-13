import { PushPreferences } from "../../push/presentation/PushPreferences";
import type { NotificationContextGateway } from "../data/context-gateway";
const NotificationContextPanel = lazy(() =>
  import("./NotificationContextPanel").then((module) => ({
    default: module.NotificationContextPanel,
  })),
);
import { accountGateway, type AccountGateway } from "../../../core/api/account";
import { useNotificationSummary } from "./NotificationProvider";
import {
  lazy,
  Suspense,
  useId,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { useForegroundPolling } from "../../../core/polling/use-foreground-polling";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { notificationGateway, type NotificationGateway } from "../data/gateway";
import { notificationCopy } from "./messages";
const policy = {
  screen: "notifications",
  initialAction: "view_notifications",
  refreshAction: "refresh_notifications",
  intervalMs: 30000,
} as const;
export function NotificationPanel(props: {
  auth: AuthGateway;
  uid: string;
  language: Language;
  client?: NotificationGateway;
  profileClient?: AccountGateway;
  contextClient?: NotificationContextGateway;
}) {
  return <InboxSession key={props.uid} {...props} />;
}
function InboxSession({
  auth,
  uid,
  language,
  client: supplied,
  profileClient: suppliedProfile,
  contextClient,
}: Parameters<typeof NotificationPanel>[0]) {
  const client = useMemo(
    () => supplied ?? notificationGateway(auth, uid),
    [supplied, auth, uid],
  );
  const profile = useMemo(
    () => suppliedProfile ?? accountGateway(auth, uid),
    [suppliedProfile, auth, uid],
  );
  const prepared = useRef(false),
    summary = useNotificationSummary();
  const [opened, setOpened] = useState<number | null>(null),
    detailId = useId();
  const [pages, setPages] = useState(1),
    [unreadOnly, setUnreadOnly] = useState(false),
    [busy, setBusy] = useState<number | null>(null),
    [notice, setNotice] = useState<"readSaved" | "changed" | "failed" | null>(
      null,
    );
  const request = useRef<AbortController | null>(null),
    locked = useRef(false),
    alive = useRef(true);
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!prepared.current) {
        await profile.load(signal);
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        prepared.current = true;
      }
      return client.load(pages, unreadOnly, signal);
    },
    [profile, client, pages, unreadOnly],
  );
  const state = useForegroundPolling(
      policy,
      JSON.stringify([uid, unreadOnly]),
      load,
    ),
    t = notificationCopy[language],
    denied = state.failure === "denied";
  useUsageScreen("notifications");
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
    };
  }, []);
  const blockSummary = summary?.blockAccess;
  useEffect(() => {
    if (denied) {
      request.current?.abort();
      setNotice(null);
      setOpened(null);
      blockSummary?.();
    }
  }, [denied, blockSummary]);
  async function markRead(id: number) {
    if (
      locked.current ||
      state.busy ||
      state.failure ||
      !state.data?.notifications.some(
        (item) => item.id === id && item.readAt === null,
      )
    )
      return;
    locked.current = true;
    setBusy(id);
    setNotice(null);
    const controller = new AbortController();
    request.current = controller;
    const finish = startUsageAction("notifications", "read_notification");
    try {
      await client.read(id, controller.signal);
      finish(controller.signal.aborted ? "cancelled" : "success");
      if (alive.current && !controller.signal.aborted) {
        setNotice("readSaved");
        state.refreshAfterChange();
        summary?.refresh();
      }
    } catch (error) {
      finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
      if (alive.current && !controller.signal.aborted) {
        const code = (error as { response?: { status?: number } })?.response
          ?.status;
        if (code === 401 || code === 403) {
          state.blockAccess();
          summary?.blockAccess();
          setNotice(null);
        } else {
          setNotice(code === 404 || code === 409 ? "changed" : "failed");
          state.refreshAfterChange();
        }
      }
    } finally {
      locked.current = false;
      if (alive.current && !controller.signal.aborted) setBusy(null);
    }
  }
  const format = (stamp: number) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(stamp);
  return (
    <section className="notification-panel" aria-label={t.title}>
      <div className="notification-heading">
        <h2>{t.title}</h2>
        {state.data && !denied && (
          <p aria-live="polite">
            {t.unread}:{" "}
            <strong>
              {new Intl.NumberFormat(language).format(state.data.unreadCount)}
            </strong>
          </p>
        )}
      </div>
      {!denied && state.data && (
        <PushPreferences auth={auth} uid={uid} language={language} />
      )}
      <p>{t.lead}</p>
      <p className="hint">{t.privacy}</p>
      <p className="hint">{t.localTime}</p>
      <div className="notification-filters" role="group" aria-label={t.title}>
        <button
          type="button"
          className="secondary"
          aria-pressed={!unreadOnly}
          disabled={busy !== null || denied}
          onClick={() => {
            setUnreadOnly(false);
            setPages(1);
            setNotice(null);
          }}
        >
          {t.all}
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={unreadOnly}
          disabled={busy !== null || denied}
          onClick={() => {
            setUnreadOnly(true);
            setPages(1);
            setNotice(null);
          }}
        >
          {t.onlyUnread}
        </button>
      </div>
      {!state.data && state.busy && <p role="status">{t.loading}</p>}
      {state.failure && <p role="alert">{t[state.failure]}</p>}
      {notice && !denied && (
        <p role={notice === "readSaved" ? "status" : "alert"}>{t[notice]}</p>
      )}
      {state.data && !denied && (
        <>
          <p className="hint">
            {t.updated}:{" "}
            <time dateTime={new Date(state.data.generatedAt).toISOString()}>
              {format(state.data.generatedAt)}
            </time>
          </p>
          {!state.data.notifications.length && <p>{t.empty}</p>}
          <ul className="notification-list">
            {state.data.notifications.map((item) => (
              <li
                key={item.id}
                className={item.readAt === null ? "notification-unread" : ""}
              >
                <span className="notification-dot" aria-hidden="true" />
                <div className="notification-content">
                  <h3>{t[item.kind]}</h3>
                  <p>
                    {language === "ar" && item.clinic.nameAr
                      ? item.clinic.nameAr
                      : item.clinic.name}
                  </p>
                  <time dateTime={new Date(item.occurredAt).toISOString()}>
                    {format(item.occurredAt)}
                  </time>
                  {item.readAt === null ? (
                    <button
                      type="button"
                      className="secondary"
                      disabled={
                        busy !== null || state.busy || state.failure !== null
                      }
                      onClick={() => void markRead(item.id)}
                    >
                      {busy === item.id ? t.reading : t.read}
                    </button>
                  ) : (
                    <span className="notification-read-label">
                      {t.readState}
                    </span>
                  )}
                  <button
                    type="button"
                    className="text-button"
                    aria-expanded={opened === item.id}
                    aria-controls={opened === item.id ? detailId : undefined}
                    disabled={busy !== null || state.failure !== null}
                    onClick={() =>
                      setOpened((current) =>
                        current === item.id ? null : item.id,
                      )
                    }
                  >
                    {opened === item.id ? t.close : t.open}
                  </button>
                  {opened === item.id && (
                    <div id={detailId}>
                      <Suspense fallback={<p role="status">{t.loading}</p>}>
                        <NotificationContextPanel
                          key={`${uid}:${item.id}`}
                          auth={auth}
                          uid={uid}
                          target={{
                            clinicId: item.clinic.clinicId,
                            appointmentId: item.appointmentId,
                          }}
                          language={language}
                          client={contextClient}
                          onUnavailable={() => {
                            setOpened(null);
                            setNotice("changed");
                            state.refreshAfterChange();
                            summary?.refresh();
                          }}
                        />
                      </Suspense>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {state.data.nextAfter && (
            <button
              type="button"
              className="secondary"
              disabled={busy !== null || state.busy}
              onClick={() => setPages((count) => count + 1)}
            >
              {t.more}
            </button>
          )}
        </>
      )}
      <button
        type="button"
        className="secondary"
        disabled={busy !== null || state.busy || denied}
        onClick={state.refresh}
      >
        {state.busy && state.data ? t.refreshing : t.refresh}
      </button>
    </section>
  );
}
