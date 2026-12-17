import { normalizeContactPhone } from "../../patient-contact/contact";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClinicMembership,
  StaffAppointment,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { useLiveQueue } from "../data/use-live-queue";
import {
  clinicalOutcome,
  staffQueueGateway,
  type ClinicalAction,
  type StaffQueueGateway,
} from "../data/staff-gateway";
import { canConfirmCheckIn } from "../../reception/presentation/ReceptionPanel";
import { clinicCalendarDay } from "../../appointments/domain/arrival";
import { appointmentCopy } from "../../appointments/presentation/messages";
import { receptionCopy } from "../../reception/presentation/messages";
import { queueCopy } from "./messages";
import { staffQueueCopy } from "./staff-messages";
import { QueueView } from "./QueuePanel";
export function StaffQueuePanel(props: {
  auth: AuthGateway;
  uid: string;
  clinic: ClinicMembership;
  language: Language;
  client?: StaffQueueGateway;
  onAccessDenied?: () => void;
}) {
  const scope = JSON.stringify([
    props.uid,
    props.clinic.clinicId,
    props.clinic.role,
    props.clinic.isOwner,
    props.clinic.timezone,
  ]);
  return <StaffQueueSession key={scope} {...props} />;
}
function StaffQueueSession({
  auth,
  uid,
  clinic,
  language,
  client: supplied,
  onAccessDenied,
}: Parameters<typeof StaffQueuePanel>[0]) {
  const client = useMemo(
    () => supplied ?? staffQueueGateway(auth, uid, clinic.clinicId),
    [supplied, auth, uid, clinic.clinicId],
  );
  const [pages, setPages] = useState(1),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(false),
    [denied, setDenied] = useState(false),
    [notice, setNotice] = useState<"saved" | "conflict" | "failed" | null>(
      null,
    ),
    [confirmation, setConfirmation] = useState<{
      id: string;
      action: ClinicalAction;
    } | null>(null),
    [present, setPresent] = useState(false),
    [deskPhone, setDeskPhone] = useState("");
  const request = useRef<AbortController | null>(null),
    lock = useRef(false),
    alive = useRef(true);
  const permitted =
    clinic.isOwner ||
    ["practitioner", "dentist", "receptionist"].includes(clinic.role);
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!permitted || denied)
        return Promise.reject({ response: { status: 403 } });
      return client.load(pages, signal);
    },
    [client, pages, epoch, permitted, denied],
  );
  const state = useLiveQueue(
      JSON.stringify([uid, clinic.clinicId, denied]),
      load,
    ),
    t = staffQueueCopy[language],
    q = queueCopy[language],
    r = receptionCopy[language];
  const inaccessible = denied || !permitted || state.failure === "denied";
  const accessCallback = useRef(onAccessDenied);
  accessCallback.current = onAccessDenied;
  useEffect(() => {
    if (inaccessible) accessCallback.current?.();
  }, [inaccessible]);
  const data = inaccessible ? null : state.data;
  useUsageScreen("queue", permitted);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (inaccessible) {
      request.current?.abort();
      setConfirmation(null);
      setPresent(false);
      setDeskPhone("");
      setNotice(null);
    }
  }, [inaccessible]);
  function actions(row: StaffAppointment): ClinicalAction[] {
    const a = row.appointment,
      result: ClinicalAction[] = [];
    if (
      (clinic.isOwner || clinic.role === "receptionist") &&
      canConfirmCheckIn(row)
    )
      result.push("confirm_arrival");
    if (row.canManageConsultation && a.kind === "clinic") {
      if (a.status === "in_consultation") result.push("complete_consultation");
      else if (
        a.status === "checked_in" &&
        a.checkedInAt != null &&
        clinicCalendarDay(Date.now(), clinic.timezone) ===
          clinicCalendarDay(a.startsAt, clinic.timezone)
      )
        result.push("start_consultation");
    }
    return result;
  }
  async function act() {
    if (lock.current || !confirmation || inaccessible) return;
    if (
      confirmation.action === "confirm_arrival" &&
      (!present || !normalizeContactPhone(deskPhone))
    ) {
      setNotice("failed");
      return;
    }
    const row = data?.appointments.find(
      (row) => row.appointment.id === confirmation.id,
    );
    if (!row || !actions(row).includes(confirmation.action)) {
      setConfirmation(null);
      setNotice("conflict");
      return;
    }
    lock.current = true;
    setBusy(true);
    setNotice(null);
    const controller = new AbortController();
    request.current = controller;
    const finish = startUsageAction("queue", confirmation.action);
    try {
      const result = await client.act(
          confirmation.action,
          confirmation.id,
          controller.signal,
          normalizeContactPhone(deskPhone) ?? undefined,
        ),
        outcome = clinicalOutcome(confirmation.action, result);
      finish(controller.signal.aborted ? "cancelled" : outcome);
      if (alive.current && !controller.signal.aborted) {
        setNotice(outcome === "success" ? "saved" : "conflict");
        setConfirmation(null);
        setPresent(false);
        setDeskPhone("");
        setEpoch((n) => n + 1);
      }
    } catch (error) {
      finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
      if (alive.current && !controller.signal.aborted) {
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        if (status === 401 || status === 403) {
          setDenied(true);
          setConfirmation(null);
        } else {
          setNotice(status === 409 || status === 404 ? "conflict" : "failed");
          setConfirmation(null);
          setEpoch((n) => n + 1);
        }
      }
    } finally {
      lock.current = false;
      if (alive.current && !controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="queue-panel" aria-label={t.title}>
      <h4>{t.title}</h4>
      <p>{t.intro}</p>
      <p className="hint">{t.assigned}</p>
      {inaccessible ? (
        <p role="alert">{q.denied}</p>
      ) : (
        <>
          {!data && state.busy && <p role="status">{q.loading}</p>}
          {state.failure && <p role="alert">{q[state.failure]}</p>}
          {notice && (
            <p role={notice === "saved" ? "status" : "alert"}>{t[notice]}</p>
          )}
          {busy && <p role="status">{t.saving}</p>}
          {data && (
            <>
              <QueueView
                queue={data.queue}
                language={language}
                zone={clinic.timezone}
              />
              <p>
                {t.arrivals}:{" "}
                <strong>
                  {new Intl.NumberFormat(language).format(data.arrivalRequests)}
                </strong>
              </p>
              {!data.appointments.length && <p>{t.empty}</p>}
              <ul className="appointment-list">
                {data.appointments.map((row) => (
                  <li key={row.appointment.id}>
                    <h5>{row.patient.name}</h5>
                    <p>{appointmentCopy[language][row.appointment.status]}</p>
                    <div className="queue-patient-contact">
                      <bdi dir="ltr">{row.patient.email}</bdi>
                      {row.patient.phone && (
                        <bdi dir="ltr">{row.patient.phone}</bdi>
                      )}
                    </div>
                    {row.appointment.status === "scheduled" &&
                      row.appointment.arrivalRequestedAt != null && (
                        <p>{r.arrival}</p>
                      )}
                    <div className="appointment-actions">
                      {actions(row).map((action) => (
                        <button
                          key={action}
                          type="button"
                          disabled={
                            busy || state.busy || state.failure !== null
                          }
                          onClick={() => {
                            setConfirmation({ id: row.appointment.id, action });
                            setPresent(false);
                            setDeskPhone("");
                            setNotice(null);
                          }}
                        >
                          {action === "confirm_arrival"
                            ? r.checkIn
                            : action === "start_consultation"
                              ? t.start
                              : t.complete}
                        </button>
                      ))}
                    </div>
                    {confirmation?.id === row.appointment.id && (
                      <form
                        className="cancel-confirmation"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void act();
                        }}
                      >
                        <p>
                          {confirmation.action === "confirm_arrival"
                            ? r.arrival
                            : confirmation.action === "start_consultation"
                              ? t.startConfirm
                              : t.completeConfirm}
                        </p>
                        {confirmation.action === "confirm_arrival" && (
                          <>
                            <label>
                              {language === "ar"
                                ? "هاتف المريض برمز الدولة"
                                : "Patient phone with country code"}
                              <input
                                type="tel"
                                dir="ltr"
                                required
                                value={deskPhone}
                                onChange={(event) =>
                                  setDeskPhone(event.target.value)
                                }
                                disabled={busy}
                              />
                            </label>
                            <label className="checkbox-label">
                              <input
                                type="checkbox"
                                checked={present}
                                onChange={(event) =>
                                  setPresent(event.target.checked)
                                }
                                onInvalid={() =>
                                  startUsageAction(
                                    "queue",
                                    "confirm_arrival",
                                  )("validation")
                                }
                                required
                                disabled={busy}
                              />
                              {r.presence}
                            </label>
                          </>
                        )}
                        <div className="appointment-actions">
                          <button
                            disabled={
                              busy || state.busy || state.failure !== null
                            }
                            type="submit"
                          >
                            {t.confirm}
                          </button>
                          <button
                            className="secondary"
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmation(null)}
                          >
                            {t.back}
                          </button>
                        </div>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
              {data.nextAfter && (
                <button
                  className="secondary"
                  disabled={busy || state.busy}
                  onClick={() => setPages((n) => n + 1)}
                >
                  {t.more}
                </button>
              )}
            </>
          )}
          <button
            className="secondary"
            type="button"
            disabled={busy || state.busy}
            onClick={state.refresh}
          >
            {q.refresh}
          </button>
        </>
      )}
    </section>
  );
}
