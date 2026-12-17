import { ClinicPhones } from "../../directory/presentation/ClinicPhones";
import {
  patientContact,
  type PatientContact,
} from "../../patient-contact/contact";
import { appointmentActionOutcome } from "../domain/action-outcome";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PatientAppointment,
  User,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import { accountGateway, type AccountGateway } from "../../../core/api/account";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import type { Language } from "../../../core/i18n/messages";
import { appPath } from "../../directory/routes";
import { formatSlotTime } from "../../availability/presentation/format-slot";
import type { BookingSelection } from "../intent";
import {
  appointmentGateway,
  type AppointmentGateway,
  type BookingPreview,
} from "../data/gateway";
import { appointmentCopy } from "./messages";
export function BookingPanel({
  auth,
  uid,
  language,
  selection,
  onDismiss,
  client: supplied,
  profileClient: suppliedProfile,
  initialContact,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
  selection: BookingSelection;
  onDismiss: () => void;
  client?: AppointmentGateway;
  profileClient?: AccountGateway;
  initialContact?: PatientContact;
}) {
  const client = useMemo(
    () => supplied ?? appointmentGateway(auth, uid),
    [auth, uid, supplied],
  );
  const profileClient = useMemo(
    () => suppliedProfile ?? accountGateway(auth, uid),
    [auth, uid, suppliedProfile],
  );
  const [preview, setPreview] = useState<BookingPreview | null>(null),
    [profile, setProfile] = useState<User | null>(null),
    [result, setResult] = useState<PatientAppointment | null>(null);
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(true),
    [loadError, setLoadError] = useState(false),
    [feedback, setFeedback] = useState<
      "validation" | "failed" | "conflict" | "unavailable" | null
    >(null),
    [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null),
    lock = useRef(false),
    requestId = useRef(crypto.randomUUID());
  const t = appointmentCopy[language];
  useUsageScreen("booking");
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    lock.current = true;
    setBusy(true);
    setLoadError(false);
    setPreview(null);
    setProfile(null);
    setResult(null);
    setConsent(false);
    setFeedback(null);
    void Promise.all([
      profileClient.load(controller.signal),
      client.preview(selection, controller.signal),
    ])
      .then(([account, details]) => {
        if (controller.signal.aborted) return;
        setProfile(account.user);
        setName(initialContact?.name ?? account.user.name);
        setPhone(initialContact?.phone ?? account.user.phone);
        setPreview(details);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setLoadError(true);
          if (
            (error as { response?: { status?: number } })?.response?.status ===
            404
          )
            setFeedback("unavailable");
        }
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
    profileClient,
    selection.clinicSlug,
    selection.slotId,
    attempt,
    initialContact?.name,
    initialContact?.phone,
  ]);
  async function book() {
    if (lock.current || !profile || !preview) return;
    const finish = startUsageAction("booking", "book_appointment");
    const checked = patientContact({ name, phone });
    if (!consent || checked.error) {
      setFeedback("validation");
      finish("validation");
      return;
    }
    const contact = checked.contact;
    lock.current = true;
    setBusy(true);
    setFeedback(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      if (contact.name !== profile.name || contact.phone !== profile.phone) {
        const saved = await profileClient.save(
          { name: contact.name, phone: contact.phone, language },
          controller.signal,
        );
        if (controller.signal.aborted) {
          finish("cancelled");
          return;
        }
        setProfile(saved);
      }
      const appointment = await client.book(
        {
          slotId: selection.slotId,
          patientName: contact.name,
          patientPhone: contact.phone,
          confirmClinicAccess: true,
          requestId: requestId.current,
        },
        controller.signal,
      );
      if (!controller.signal.aborted) setResult(appointment);
      finish(
        controller.signal.aborted
          ? "cancelled"
          : appointmentActionOutcome("book_appointment", appointment),
      );
    } catch (error) {
      const outcome = safeOutcome(error);
      if (!controller.signal.aborted)
        setFeedback(outcome === "conflict" ? "conflict" : "failed");
      finish(controller.signal.aborted ? "cancelled" : outcome);
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        lock.current = false;
      }
    }
  }
  return (
    <section className="booking-panel" aria-busy={busy}>
      <h2>
        {result
          ? result.status === "scheduled"
            ? t.booked
            : t[result.status]
          : t.booking}
      </h2>
      {busy && !preview && <p role="status">{t.loading}</p>}
      {loadError && (
        <>
          <p role="alert">
            {feedback === "unavailable" ? t.unavailable : t.error}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t.retry}
          </button>
        </>
      )}
      {result ? (
        <>
          <p role="status">
            {result.status === "cancelled"
              ? t.cancelledReplay
              : result.status === "scheduled"
                ? t.bookedBody
                : t[result.status]}
          </p>
          <p>
            <strong>
              {language === "ar" && result.clinic.nameAr
                ? result.clinic.nameAr
                : result.clinic.name}
            </strong>
          </p>
          <p>
            {formatSlotTime(result.startsAt, result.clinic.timezone, language)}
          </p>
          <ClinicPhones profile={result.clinic} language={language} />
          <p>{t[result.status]}</p>
        </>
      ) : (
        preview &&
        profile && (
          <>
            <div className="appointment-summary">
              <h3>
                {language === "ar" && preview.clinic.profile.nameAr
                  ? preview.clinic.profile.nameAr
                  : preview.clinic.profile.name}
              </h3>
              <p>
                {language === "ar" && preview.clinic.profile.locationAr
                  ? preview.clinic.profile.locationAr
                  : preview.clinic.profile.location}
              </p>
              <ClinicPhones
                profile={preview.clinic.profile}
                language={language}
              />
              <p>
                {language === "ar" && preview.slot.publicNameAr
                  ? preview.slot.publicNameAr
                  : preview.slot.publicName}
              </p>
              <p>{t[preview.slot.kind]}</p>
              <time dateTime={new Date(preview.slot.startsAt).toISOString()}>
                {formatSlotTime(
                  preview.slot.startsAt,
                  preview.clinic.timezone,
                  language,
                )}
              </time>
              <p>
                {t.zone}: <bdi>{preview.clinic.timezone}</bdi>
              </p>
            </div>
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void book();
              }}
            >
              <p className="hint">{t.profileHint}</p>
              <label>
                {t.name}
                <input
                  required
                  autoComplete="name"
                  value={name}
                  maxLength={100}
                  disabled={busy}
                  onChange={(event) => {
                    setName(event.target.value);
                    setConsent(false);
                    setFeedback(null);
                  }}
                />
              </label>
              <label>
                {t.phone}
                <input
                  required
                  dir="ltr"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  maxLength={30}
                  disabled={busy}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    setConsent(false);
                    setFeedback(null);
                  }}
                />
              </label>
              <p>
                {t.email}: <bdi>{profile.email}</bdi>
              </p>
              <label className="publication-consent">
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={busy}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <span>{t.consent}</span>
              </label>
              {feedback && <p role="alert">{t[feedback]}</p>}
              <button disabled={busy} type="submit">
                {busy ? t.busy : t.book}
              </button>
            </form>
          </>
        )
      )}
      <div className="appointment-actions">
        <button
          className="secondary"
          type="button"
          disabled={busy}
          onClick={onDismiss}
        >
          {t.back}
        </button>
        <a className="browse-link" href={appPath(language, "clinics/")}>
          {t.browse}
        </a>
      </div>
    </section>
  );
}
