import { normalizeContactPhone } from "../../patient-contact/contact";
import type { ReactNode } from "react";
import { videoCopy } from "../../video/presentation/messages";
import { appointmentActionOutcome } from "../../appointments/domain/action-outcome";
import { useEffect, useRef, useState } from "react";
import type {
  ClinicMembership,
  StaffAppointment,
} from "@aladdin/bookwell-contract/client";
import type { Language } from "../../../core/i18n/messages";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { clinicCalendarDay } from "../../appointments/domain/arrival";
import { appointmentCopy } from "../../appointments/presentation/messages";
import { formatSlotTime } from "../../availability/presentation/format-slot";
import { clinicToday, clinicDayRange } from "../data/clinic-day";
import type { ReceptionGateway } from "../data/gateway";
import { receptionCopy } from "./messages";
export function canConfirmCheckIn(item: StaffAppointment, now = Date.now()) {
  const appointment = item.appointment;
  if (
    appointment.kind !== "clinic" ||
    appointment.status !== "scheduled" ||
    !appointment.practitionerAvailable
  )
    return false;
  try {
    return (
      clinicCalendarDay(now, appointment.clinic.timezone) ===
      clinicCalendarDay(appointment.startsAt, appointment.clinic.timezone)
    );
  } catch {
    return false;
  }
}
export function ReceptionPanel({
  clinic,
  language,
  client,
  renderVideo,
  initialDay,
}: {
  initialDay?: string;
  clinic: ClinicMembership;
  language: Language;
  client: ReceptionGateway;
  renderVideo?: (
    record: StaffAppointment,
    onFinished: (status: "completed" | "cancelled") => void,
    onAccessDenied: () => void,
  ) => ReactNode;
}) {
  const t = receptionCopy[language],
    status = appointmentCopy[language],
    permitted =
      clinic.isOwner ||
      ["practitioner", "dentist", "receptionist"].includes(clinic.role),
    canConfirm = clinic.isOwner || clinic.role === "receptionist";
  const [videoId, setVideoId] = useState<string | null>(null);
  const [day, setDay] = useState(() => {
      try {
        return initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay)
          ? initialDay
          : clinicToday(clinic.timezone);
      } catch {
        return "";
      }
    }),
    [attempt, setAttempt] = useState(0),
    [items, setItems] = useState<StaffAppointment[]>([]),
    [loadedFor, setLoadedFor] = useState<string | null>(null),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(true),
    [failure, setFailure] = useState<"error" | "denied" | "invalidDay" | null>(
      null,
    ),
    [notice, setNotice] = useState<
      "saved" | "updated" | "failed" | "conflict" | "validation" | null
    >(null),
    [confirm, setConfirm] = useState<string | null>(null),
    [present, setPresent] = useState(false),
    [deskPhone, setDeskPhone] = useState("");
  const scope = JSON.stringify([
    clinic.clinicId,
    clinic.role,
    clinic.isOwner,
    clinic.timezone,
    day,
  ]);
  const visibleItems = permitted && loadedFor === scope ? items : [];
  const request = useRef<AbortController | null>(null),
    lock = useRef(false);
  useUsageScreen("clinic", permitted);
  useEffect(() => {
    request.current?.abort();
    setItems([]);
    setLoadedFor(null);
    setNext(null);
    setFailure(null);
    setNotice(null);
    setConfirm(null);
    setPresent(false);
    setDeskPhone("");
    if (!permitted) {
      setBusy(false);
      setFailure("denied");
      return;
    }
    let range;
    try {
      range = clinicDayRange(day, clinic.timezone);
    } catch {
      setBusy(false);
      setFailure("invalidDay");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    lock.current = true;
    setBusy(true);
    void client
      .list(clinic.clinicId, range, undefined, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setItems(page.appointments);
          setLoadedFor(scope);
          setNext(page.nextAfter);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setFailure(safeOutcome(error) === "permission" ? "denied" : "error");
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
  }, [
    client,
    clinic.clinicId,
    clinic.timezone,
    clinic.role,
    clinic.isOwner,
    day,
    attempt,
    permitted,
    scope,
  ]);
  async function more() {
    if (lock.current || !next) return;
    lock.current = true;
    setBusy(true);
    setFailure(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      const page = await client.list(
        clinic.clinicId,
        clinicDayRange(day, clinic.timezone),
        next,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setItems((old) => [
          ...old,
          ...page.appointments.filter(
            (item) =>
              !old.some(
                (existing) => existing.appointment.id === item.appointment.id,
              ),
          ),
        ]);
        setNext(page.nextAfter);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const denied = safeOutcome(error) === "permission";
        if (denied) {
          setItems([]);
          setNext(null);
          setConfirm(null);
          setPresent(false);
          setDeskPhone("");
        }
        setFailure(denied ? "denied" : "error");
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        lock.current = false;
      }
    }
  }
  async function checkIn(id: string) {
    if (lock.current || confirm !== id || !canConfirm) return;
    const finish = startUsageAction("clinic", "confirm_arrival");
    const phone = normalizeContactPhone(deskPhone);
    const row = items.find((item) => item.appointment.id === id);
    if (
      !present ||
      !phone ||
      phone !== normalizeContactPhone(row?.patient.phone ?? "")
    ) {
      setNotice("validation");
      finish("validation");
      return;
    }
    lock.current = true;
    setBusy(true);
    setNotice(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      const updated = await client.checkIn(
        clinic.clinicId,
        id,
        controller.signal,
        phone,
      );
      if (!controller.signal.aborted) {
        setItems((old) =>
          old.map((item) => (item.appointment.id === id ? updated : item)),
        );
        setConfirm(null);
        setPresent(false);
        setDeskPhone("");
        setNotice(
          updated.appointment.status === "checked_in" &&
            updated.appointment.checkedInAt != null
            ? "saved"
            : "updated",
        );
      }
      finish(
        controller.signal.aborted
          ? "cancelled"
          : appointmentActionOutcome("confirm_arrival", updated.appointment),
      );
    } catch (error) {
      const outcome = safeOutcome(error);
      if (!controller.signal.aborted) {
        if (outcome === "permission") {
          setItems([]);
          setNext(null);
          setConfirm(null);
          setPresent(false);
          setDeskPhone("");
          setFailure("denied");
        } else setNotice(outcome === "conflict" ? "conflict" : "failed");
      }
      finish(controller.signal.aborted ? "cancelled" : outcome);
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        lock.current = false;
      }
    }
  }
  return (
    <section className="reception-panel" aria-busy={busy} aria-label={t.title}>
      <h4>{t.title}</h4>
      <label>
        {t.day}
        <input
          type="date"
          value={day}
          disabled={busy || !permitted}
          onChange={(event) => setDay(event.target.value)}
        />
      </label>
      <p className="reception-zone">
        {t.zone}: <bdi>{clinic.timezone}</bdi>
      </p>
      {!canConfirm && permitted && <p className="hint">{t.readOnly}</p>}
      {busy && !visibleItems.length && <p role="status">{t.loading}</p>}
      {failure && (
        <div>
          <p role="alert">{t[failure]}</p>
          {failure !== "invalidDay" && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                next && failure !== "denied"
                  ? void more()
                  : setAttempt((n) => n + 1)
              }
            >
              {t.retry}
            </button>
          )}
        </div>
      )}
      {notice && !confirm && (
        <p
          role={
            ["failed", "conflict", "validation"].includes(notice)
              ? "alert"
              : "status"
          }
        >
          {t[notice]}
        </p>
      )}
      {!busy && !failure && !visibleItems.length && <p>{t.empty}</p>}
      <ul className="appointment-list">
        {visibleItems.map((item) => {
          const appointment = item.appointment;
          return (
            <li key={appointment.id} className="appointment-card">
              <div className="slot-card-top">
                <h5>{item.patient.name || t.contact}</h5>
                <span className="slot-kind">{status[appointment.status]}</span>
              </div>
              <p>
                {language === "ar" && appointment.practitioner.publicNameAr
                  ? appointment.practitioner.publicNameAr
                  : appointment.practitioner.publicName}
              </p>
              <time dateTime={new Date(appointment.startsAt).toISOString()}>
                {formatSlotTime(
                  appointment.startsAt,
                  appointment.clinic.timezone,
                  language,
                )}
              </time>
              <p>{status[appointment.kind]}</p>
              <div className="patient-contact">
                <span>{t.contact}</span>
                <bdi>
                  {item.patient.email.split("@")[0]}@<wbr />
                  {item.patient.email.split("@")[1]}
                </bdi>
                {item.patient.phone && <bdi>{item.patient.phone}</bdi>}
              </div>
              {renderVideo &&
                appointment.kind === "video" &&
                item.canManageConsultation && (
                  <>
                    <button
                      type="button"
                      className="secondary"
                      aria-expanded={videoId === appointment.id}
                      onClick={() =>
                        setVideoId((current) =>
                          current === appointment.id ? null : appointment.id,
                        )
                      }
                    >
                      {videoId === appointment.id
                        ? videoCopy[language].close
                        : videoCopy[language].title}
                    </button>
                    {videoId === appointment.id &&
                      renderVideo(
                        item,
                        (status) =>
                          setItems((rows) =>
                            rows.map((row) =>
                              row.appointment.id === appointment.id
                                ? {
                                    ...row,
                                    appointment: { ...row.appointment, status },
                                  }
                                : row,
                            ),
                          ),
                        () => {
                          setItems([]);
                          setFailure("denied");
                        },
                      )}
                  </>
                )}
              {appointment.arrivalRequestedAt != null &&
                appointment.status === "scheduled" && <p>{t.arrival}</p>}
              {!appointment.practitionerAvailable &&
                ["scheduled", "checked_in"].includes(appointment.status) && (
                  <p>{t.handover}</p>
                )}
              {canConfirm &&
                canConfirmCheckIn(item) &&
                (confirm === appointment.id ? (
                  <div className="cancel-confirmation">
                    <label>
                      {language === "ar"
                        ? "هاتف المريض برمز الدولة"
                        : "Patient phone with country code"}
                      <input
                        type="tel"
                        dir="ltr"
                        required
                        value={deskPhone}
                        onChange={(event) => setDeskPhone(event.target.value)}
                        disabled={busy}
                      />
                    </label>
                    {notice && <p role="alert">{t[notice]}</p>}
                    <label className="publication-consent">
                      <input
                        type="checkbox"
                        checked={present}
                        disabled={busy}
                        onChange={(event) => {
                          setPresent(event.target.checked);
                          setNotice(null);
                        }}
                      />
                      <span>{t.presence}</span>
                    </label>
                    <div className="appointment-actions">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void checkIn(appointment.id)}
                      >
                        {busy ? t.saving : t.confirm}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => {
                          setConfirm(null);
                          setPresent(false);
                          setDeskPhone("");
                          setNotice(null);
                        }}
                      >
                        {t.keep}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirm(appointment.id);
                      setPresent(false);
                      setDeskPhone("");
                      setNotice(null);
                    }}
                  >
                    {t.checkIn}
                  </button>
                ))}
            </li>
          );
        })}
      </ul>
      {next && !failure && (
        <button type="button" disabled={busy} onClick={() => void more()}>
          {t.more}
        </button>
      )}
      <button
        type="button"
        className="text-button"
        disabled={busy || !permitted}
        onClick={() => setAttempt((n) => n + 1)}
      >
        {t.refresh}
      </button>
    </section>
  );
}
