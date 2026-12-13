import { videoCopy } from "../../video/presentation/messages";
const VideoPanel = lazy(() =>
  import("../../video/presentation/VideoPanel").then((module) => ({
    default: module.VideoPanel,
  })),
);
import { appointmentActionOutcome } from "../domain/action-outcome";
import { canRequestArrival } from "../domain/arrival";
import { accountGateway, type AccountGateway } from "../../../core/api/account";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { queueCopy } from "../../queue/presentation/messages";
const PatientQueuePanel = lazy(() =>
  import("../../queue/presentation/QueuePanel").then((module) => ({
    default: module.PatientQueuePanel,
  })),
);
import type { PatientAppointment } from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { formatSlotTime } from "../../availability/presentation/format-slot";
import { appPath } from "../../directory/routes";
import { appointmentGateway, type AppointmentGateway } from "../data/gateway";
import { appointmentCopy } from "./messages";
export function AppointmentsPanel({
  auth,
  uid,
  language,
  client: supplied,
  profileClient: suppliedProfile,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
  client?: AppointmentGateway;
  profileClient?: AccountGateway;
}) {
  const client = useMemo(
      () => supplied ?? appointmentGateway(auth, uid),
      [auth, uid, supplied],
    ),
    t = appointmentCopy[language];
  const profileClient = useMemo(
    () => suppliedProfile ?? accountGateway(auth, uid),
    [auth, uid, suppliedProfile],
  );
  const [items, setItems] = useState<PatientAppointment[]>([]),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(true),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0),
    [confirm, setConfirm] = useState<string | null>(null),
    [arrivalConfirm, setArrivalConfirm] = useState<string | null>(null),
    [notice, setNotice] = useState<
      | "cancelledNotice"
      | "failed"
      | "arrivalRequested"
      | "alreadyCheckedIn"
      | "arrivalUnavailable"
      | null
    >(null);
  const [queueId, setQueueId] = useState<string | null>(null);
  const [videoId, setVideoId] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null),
    lock = useRef(false);
  useUsageScreen("appointment");
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    setItems([]);
    setNext(null);
    setConfirm(null);
    setArrivalConfirm(null);
    setQueueId(null);
    setVideoId(null);
    setNotice(null);
    void profileClient
      .load(controller.signal)
      .then(() => {
        if (controller.signal.aborted)
          throw new DOMException("Aborted", "AbortError");
        return client.list(undefined, controller.signal);
      })
      .then((page) => {
        if (!controller.signal.aborted) {
          setItems(page.appointments);
          setNext(page.nextAfter);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBusy(false);
          lock.current = false;
        }
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [client, profileClient, attempt]);
  async function more() {
    if (lock.current || !next) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    const controller = new AbortController();
    request.current = controller;
    try {
      const page = await client.list(next, controller.signal);
      if (!controller.signal.aborted) {
        setItems((old) => [
          ...old,
          ...page.appointments.filter(
            (item) => !old.some((existing) => existing.id === item.id),
          ),
        ]);
        setNext(page.nextAfter);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function arrive(id: string) {
    if (lock.current || arrivalConfirm !== id) return;
    const finish = startUsageAction("appointment", "request_arrival");
    lock.current = true;
    setBusy(true);
    setNotice(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      const updated = await client.arrive(id, controller.signal);
      if (!controller.signal.aborted) {
        setItems((old) => old.map((item) => (item.id === id ? updated : item)));
        setArrivalConfirm(null);
        setNotice(
          updated.status === "scheduled" && updated.arrivalRequestedAt != null
            ? "arrivalRequested"
            : updated.status === "checked_in"
              ? "alreadyCheckedIn"
              : "arrivalUnavailable",
        );
      }
      finish(
        controller.signal.aborted
          ? "cancelled"
          : appointmentActionOutcome("request_arrival", updated),
      );
    } catch (error) {
      if (!controller.signal.aborted) setNotice("failed");
      finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
    } finally {
      if (!controller.signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function cancel(id: string) {
    if (lock.current || confirm !== id) return;
    const finish = startUsageAction("appointment", "cancel_appointment");
    lock.current = true;
    setBusy(true);
    setNotice(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      const updated = await client.cancel(id, controller.signal);
      if (!controller.signal.aborted) {
        setItems((old) => old.map((item) => (item.id === id ? updated : item)));
        setConfirm(null);
        setNotice(
          updated.status === "cancelled"
            ? "cancelledNotice"
            : "arrivalUnavailable",
        );
      }
      finish(
        controller.signal.aborted
          ? "cancelled"
          : appointmentActionOutcome("cancel_appointment", updated),
      );
    } catch (error) {
      if (!controller.signal.aborted) setNotice("failed");
      finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
    } finally {
      if (!controller.signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <section className="appointments-panel" aria-busy={busy}>
      <h2>{t.title}</h2>
      {busy && !items.length && <p role="status">{t.loading}</p>}
      {failed && (
        <>
          <p role="alert">{t.error}</p>
          <button
            disabled={busy}
            onClick={() => (next ? void more() : setAttempt((n) => n + 1))}
          >
            {t.retry}
          </button>
        </>
      )}
      {notice && (
        <p role={notice === "failed" ? "alert" : "status"}>{t[notice]}</p>
      )}
      {!busy && !failed && !items.length && (
        <>
          <p>{t.empty}</p>
          <a className="browse-link" href={appPath(language, "clinics/")}>
            {t.browse}
          </a>
        </>
      )}
      <ul className="appointment-list">
        {items.map((item) => (
          <li key={item.id} className="appointment-card">
            <div className="slot-card-top">
              <h3>
                {language === "ar" && item.clinic.nameAr
                  ? item.clinic.nameAr
                  : item.clinic.name}
              </h3>
              <span className="slot-kind">{t[item.status]}</span>
            </div>
            <p>
              {language === "ar" && item.practitioner.publicNameAr
                ? item.practitioner.publicNameAr
                : item.practitioner.publicName}
            </p>
            <time dateTime={new Date(item.startsAt).toISOString()}>
              {formatSlotTime(item.startsAt, item.clinic.timezone, language)}
            </time>
            <p>
              {t[item.kind]} · <bdi>{item.clinic.timezone}</bdi>
            </p>
            <p>
              {language === "ar" && item.clinic.locationAr
                ? item.clinic.locationAr
                : item.clinic.location}
            </p>
            {(item.clinic.publicPhone || item.clinic.publicEmail) && (
              <p>
                {t.contact}:{" "}
                <bdi>
                  {[item.clinic.publicPhone, item.clinic.publicEmail]
                    .filter(Boolean)
                    .join(" · ")}
                </bdi>
              </p>
            )}
            {!item.practitionerAvailable &&
              ["scheduled", "checked_in"].includes(item.status) && (
                <p>{t.providerUnavailable}</p>
              )}
            {item.status === "scheduled" && item.arrivalRequestedAt != null && (
              <p role="status">{t.arrivalWaiting}</p>
            )}
            {item.kind === "clinic" &&
              (queueId === item.id ||
                ["scheduled", "checked_in", "in_consultation"].includes(
                  item.status,
                )) && (
                <>
                  <button
                    type="button"
                    className="secondary"
                    aria-expanded={queueId === item.id}
                    onClick={() =>
                      setQueueId((current) =>
                        current === item.id ? null : item.id,
                      )
                    }
                  >
                    {queueId === item.id
                      ? queueCopy[language].close
                      : queueCopy[language].view}
                  </button>
                  {queueId === item.id && (
                    <Suspense
                      fallback={
                        <p role="status">{queueCopy[language].loading}</p>
                      }
                    >
                      <PatientQueuePanel
                        auth={auth}
                        uid={uid}
                        appointmentId={item.id}
                        zone={item.clinic.timezone}
                        language={language}
                        onSnapshot={(snapshot) =>
                          setItems((current) =>
                            current.map((row) =>
                              row.id === item.id
                                ? {
                                    ...row,
                                    status: snapshot.status,
                                    practitionerAvailable:
                                      snapshot.practitionerAvailable,
                                  }
                                : row,
                            ),
                          )
                        }
                      />
                    </Suspense>
                  )}
                </>
              )}
            {item.kind === "video" &&
              ["scheduled", "in_consultation", "completed"].includes(
                item.status,
              ) && (
                <>
                  <button
                    type="button"
                    className="secondary"
                    aria-expanded={videoId === item.id}
                    onClick={() =>
                      setVideoId((current) =>
                        current === item.id ? null : item.id,
                      )
                    }
                  >
                    {videoId === item.id
                      ? videoCopy[language].close
                      : videoCopy[language].title}
                  </button>
                  {videoId === item.id && (
                    <Suspense
                      fallback={
                        <p role="status">{videoCopy[language].loading}</p>
                      }
                    >
                      <VideoPanel
                        auth={auth}
                        uid={uid}
                        target={{ role: "patient", appointmentId: item.id }}
                        language={language}
                        onAccessDenied={() => {
                          setItems([]);
                          setFailed(true);
                        }}
                        onFinished={(status) =>
                          setItems((rows) =>
                            rows.map((row) =>
                              row.id === item.id ? { ...row, status } : row,
                            ),
                          )
                        }
                      />
                    </Suspense>
                  )}
                </>
              )}
            {canRequestArrival(item) &&
              (arrivalConfirm === item.id ? (
                <div className="cancel-confirmation">
                  <p>{t.arrivalConfirm}</p>
                  <div className="appointment-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void arrive(item.id)}
                    >
                      {t.sendArrival}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => setArrivalConfirm(null)}
                    >
                      {t.notYet}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setArrivalConfirm(item.id);
                    setConfirm(null);
                    setNotice(null);
                  }}
                >
                  {t.arrive}
                </button>
              ))}
            {["scheduled", "checked_in"].includes(item.status) &&
              (confirm === item.id ? (
                <div className="cancel-confirmation">
                  <p>{t.confirmCancel}</p>
                  <div className="appointment-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void cancel(item.id)}
                    >
                      {t.yesCancel}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => setConfirm(null)}
                    >
                      {t.keep}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    setConfirm(item.id);
                    setArrivalConfirm(null);
                    setNotice(null);
                  }}
                >
                  {t.cancel}
                </button>
              ))}
          </li>
        ))}
      </ul>
      {next && !failed && (
        <button type="button" disabled={busy} onClick={() => void more()}>
          {t.more}
        </button>
      )}
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => setAttempt((n) => n + 1)}
      >
        {t.refresh}
      </button>
    </section>
  );
}
