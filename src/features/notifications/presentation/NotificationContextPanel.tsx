const VideoPanel = lazy(() =>
  import("../../video/presentation/VideoPanel").then((module) => ({
    default: module.VideoPanel,
  })),
);
import {
  lazy,
  Suspense,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { useForegroundPolling } from "../../../core/polling/use-foreground-polling";
import {
  notificationContextGateway,
  type NotificationContextGateway,
  type NotificationTarget,
} from "../data/context-gateway";
import { formatSlotTime } from "../../availability/presentation/format-slot";
import { appointmentCopy } from "../../appointments/presentation/messages";
const PatientQueuePanel = lazy(() =>
  import("../../queue/presentation/QueuePanel").then((module) => ({
    default: module.PatientQueuePanel,
  })),
);
const StaffQueuePanel = lazy(() =>
  import("../../queue/presentation/StaffQueuePanel").then((module) => ({
    default: module.StaffQueuePanel,
  })),
);
const policy = {
  screen: "notifications",
  initialAction: "open_notification",
  refreshAction: "refresh_notifications",
  intervalMs: 30000,
} as const;
export function NotificationContextPanel({
  auth,
  uid,
  target,
  language,
  client: supplied,
  onUnavailable,
}: {
  auth: AuthGateway;
  uid: string;
  target: NotificationTarget;
  language: Language;
  client?: NotificationContextGateway;
  onUnavailable: () => void;
}) {
  const client = useMemo(
    () => supplied ?? notificationContextGateway(auth, uid),
    [supplied, auth, uid],
  );
  const load = useMemo(
    () => (signal: AbortSignal) => client.open(target, signal),
    [client, target.appointmentId, target.clinicId],
  );
  const state = useForegroundPolling(
      policy,
      JSON.stringify([uid, target.appointmentId, target.clinicId]),
      load,
    ),
    callback = useRef(onUnavailable);
  callback.current = onUnavailable;
  useEffect(() => {
    if (state.failure === "denied" || state.failure === "unavailable")
      callback.current();
  }, [state.failure]);
  const ar = language === "ar",
    a = state.data
      ? state.data.view === "patient"
        ? state.data.appointment
        : state.data.record.appointment
      : null;
  const staffClinic = state.data?.view === "staff" ? state.data.clinic : null;
  return (
    <section
      className="notification-context"
      aria-label={ar ? "تفاصيل الموعد" : "Appointment details"}
    >
      <h4>{ar ? "تفاصيل الموعد" : "Appointment details"}</h4>
      {!state.data && state.busy && (
        <p role="status">{ar ? "جارٍ تحميل الموعد…" : "Loading appointment…"}</p>
      )}
      {state.failure && (
        <p role="alert">
          {state.failure === "stale"
            ? ar
              ? "تعذر تحديث التفاصيل مؤقتًا. تظهر آخر بيانات مؤكدة."
              : "Details could not be refreshed. The last confirmed record is shown."
            : ar
              ? "تعذر تحميل التفاصيل. حاول مجددًا."
              : "Details could not be loaded. Please try again."}
        </p>
      )}
      {a && (
        <>
          <p>{ar && a.clinic.nameAr ? a.clinic.nameAr : a.clinic.name}</p>
          <p className="notification-current-status" aria-live="polite">
            {appointmentCopy[language][a.status]}
          </p>
          <time dateTime={new Date(a.startsAt).toISOString()}>
            {formatSlotTime(a.startsAt, a.clinic.timezone, language)}
          </time>
          <p>
            {ar && a.practitioner.publicNameAr
              ? a.practitioner.publicNameAr
              : a.practitioner.publicName}
          </p>
          {state.data?.view === "staff" && (
            <div className="notification-detail-contact">
              <strong>{state.data.record.patient.name}</strong>
              <bdi dir="ltr">{state.data.record.patient.email}</bdi>
              {state.data.record.patient.phone && (
                <bdi dir="ltr">{state.data.record.patient.phone}</bdi>
              )}
            </div>
          )}
          {state.data?.view === "patient" && a.kind === "clinic" && (
            <details className="public-availability">
              <summary>
                {ar ? "عرض قائمة انتظار العيادة" : "View clinic queue"}
              </summary>
              <LazyDetails>
                {() => (
                  <Suspense
                    fallback={
                      <p role="status">{ar ? "جارٍ التحميل…" : "Loading…"}</p>
                    }
                  >
                    <PatientQueuePanel
                      auth={auth}
                      uid={uid}
                      appointmentId={a.id}
                      zone={a.clinic.timezone}
                      language={language}
                      onAccessDenied={state.blockAccess}
                    />
                  </Suspense>
                )}
              </LazyDetails>
            </details>
          )}
          {a.kind === "video" &&
            (state.data?.view === "patient" ||
              (state.data?.view === "staff" &&
                state.data.record.canManageConsultation)) && (
              <details className="public-availability">
                <summary>
                  {ar ? "استشارة بالفيديو" : "Video consultation"}
                </summary>
                <LazyDetails>
                  {() => (
                    <Suspense
                      fallback={
                        <p role="status">{ar ? "جارٍ التحميل…" : "Loading…"}</p>
                      }
                    >
                      <VideoPanel
                        auth={auth}
                        uid={uid}
                        target={
                          state.data?.view === "staff"
                            ? {
                                role: "clinician",
                                clinicId: a.clinic.clinicId,
                                appointmentId: a.id,
                              }
                            : { role: "patient", appointmentId: a.id }
                        }
                        language={language}
                        onAccessDenied={state.blockAccess}
                        onFinished={state.refresh}
                      />
                    </Suspense>
                  )}
                </LazyDetails>
              </details>
            )}
          {staffClinic && (
            <details className="public-availability">
              <summary>
                {ar ? "مكتب العيادة المباشر" : "Live clinic desk"}
              </summary>
              <LazyDetails>
                {() => (
                  <Suspense
                    fallback={
                      <p role="status">{ar ? "جارٍ التحميل…" : "Loading…"}</p>
                    }
                  >
                    <StaffQueuePanel
                      auth={auth}
                      uid={uid}
                      clinic={staffClinic}
                      language={language}
                      onAccessDenied={state.blockAccess}
                    />
                  </Suspense>
                )}
              </LazyDetails>
            </details>
          )}
        </>
      )}
      <button
        type="button"
        className="secondary"
        disabled={state.busy || state.failure === "denied"}
        onClick={state.refresh}
      >
        {ar ? "تحديث تفاصيل الموعد" : "Refresh appointment details"}
      </button>
    </section>
  );
}
function LazyDetails({ children }: { children: () => ReactNode }) {
  const element = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const parent = element.current?.closest("details");
    if (!parent) return;
    const update = () => setOpened(parent.open);
    update();
    parent.addEventListener("toggle", update);
    return () => parent.removeEventListener("toggle", update);
  }, []);
  return <div ref={element}>{opened ? children() : null}</div>;
}
