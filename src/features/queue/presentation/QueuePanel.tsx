import { useEffect, useMemo, useRef } from "react";
import type {
  ClinicQueue,
  MyAppointmentQueue,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import {
  publicQueueGateway,
  patientQueueGateway,
  terminalPatientQueue,
  type QueueGateway,
} from "../data/gateway";
import { useLiveQueue } from "../data/use-live-queue";
import { queueCopy } from "./messages";
export function QueueView({
  queue,
  mine,
  language,
  zone,
}: {
  queue: ClinicQueue;
  mine?: MyAppointmentQueue;
  language: Language;
  zone: string;
}) {
  const t = queueCopy[language],
    number = new Intl.NumberFormat(language);
  return (
    <>
      {mine && (
        <div className="own-queue-state" aria-live="polite">
          {mine.status === "in_consultation" ? (
            <p>{t.inProgress}</p>
          ) : mine.status === "completed" ? (
            <p>{t.completed}</p>
          ) : mine.status === "cancelled" ? (
            <p>{t.cancelled}</p>
          ) : mine.status === "no_show" ? (
            <p>{t.missed}</p>
          ) : !mine.practitionerAvailable ? (
            <p>{t.handover}</p>
          ) : !mine.isCurrentClinicDay ? (
            <p>{t.day}</p>
          ) : mine.position !== null ? (
            <>
              <p>{t.position}</p>
              <strong className="queue-position">
                {number.format(mine.position)}
              </strong>
              {mine.clinicianInConsultation && <p>{t.busy}</p>}
            </>
          ) : (
            <p>{t.notChecked}</p>
          )}
        </div>
      )}
      <p className="hint">{t.totals}</p>
      <dl className="queue-counts" aria-live="polite">
        <div>
          <dt>{t.waiting}</dt>
          <dd>{number.format(queue.waiting)}</dd>
        </div>
        <div>
          <dt>{t.inConsultation}</dt>
          <dd>{number.format(queue.inConsultation)}</dd>
        </div>
      </dl>
      <p className="queue-updated">
        {t.updated}:{" "}
        <time dateTime={new Date(queue.generatedAt).toISOString()}>
          {new Intl.DateTimeFormat(language, {
            timeZone: zone,
            hour: "numeric",
            minute: "2-digit",
          }).format(queue.generatedAt)}
        </time>{" "}
        · {t.zone}
      </p>
      <p className="hint">{t.hint}</p>
    </>
  );
}
export function PublicQueuePanel({
  slug,
  zone,
  language,
  client: supplied,
}: {
  slug: string;
  zone: string;
  language: Language;
  client?: QueueGateway<ClinicQueue>;
}) {
  const client = useMemo(
      () => supplied ?? publicQueueGateway(slug),
      [supplied, slug],
    ),
    state = useLiveQueue("public:" + slug, client.load),
    t = queueCopy[language];
  useUsageScreen("queue");
  return (
    <section className="queue-panel" aria-label={t.title}>
      <h2>{t.title}</h2>
      {!state.data && state.busy && <p role="status">{t.loading}</p>}
      {state.failure && <p role="alert">{t[state.failure]}</p>}
      {state.data && (
        <QueueView queue={state.data} language={language} zone={zone} />
      )}
      <button
        type="button"
        className="secondary"
        disabled={state.busy || state.failure === "denied"}
        onClick={state.refresh}
      >
        {state.busy && state.data ? t.refreshing : t.refresh}
      </button>
    </section>
  );
}
export function PatientQueuePanel({
  auth,
  uid,
  appointmentId,
  zone,
  language,
  client: supplied,
  onSnapshot,
  onAccessDenied,
}: {
  auth: AuthGateway;
  uid: string;
  appointmentId: string;
  zone: string;
  language: Language;
  client?: QueueGateway<MyAppointmentQueue>;
  onSnapshot?: (record: MyAppointmentQueue) => void;
  onAccessDenied?: () => void;
}) {
  const client = useMemo(
      () => supplied ?? patientQueueGateway(auth, uid, appointmentId),
      [supplied, auth, uid, appointmentId],
    ),
    state = useLiveQueue(
      JSON.stringify([uid, appointmentId]),
      client.load,
      terminalPatientQueue,
    ),
    t = queueCopy[language],
    callback = useRef(onSnapshot);
  callback.current = onSnapshot;
  const accessCallback = useRef(onAccessDenied);
  accessCallback.current = onAccessDenied;
  useEffect(() => {
    if (state.failure === "denied") accessCallback.current?.();
  }, [state.failure]);
  useUsageScreen("queue");
  useEffect(() => {
    if (state.data) callback.current?.(state.data);
  }, [state.data]);
  return (
    <section className="queue-panel" aria-label={t.ownTitle}>
      <h4>{t.ownTitle}</h4>
      {!state.data && state.busy && <p role="status">{t.loading}</p>}
      {state.failure && <p role="alert">{t[state.failure]}</p>}
      {state.data && (
        <QueueView
          queue={state.data.queue}
          mine={state.data}
          language={language}
          zone={zone}
        />
      )}
      <button
        type="button"
        className="secondary"
        disabled={state.busy || state.failure === "denied"}
        onClick={state.refresh}
      >
        {state.busy && state.data ? t.refreshing : t.refresh}
      </button>
    </section>
  );
}
