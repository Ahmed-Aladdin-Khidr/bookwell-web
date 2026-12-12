import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PlatformOverview,
  PlatformClinic,
  PlatformAuditEntry,
  PlatformModerationUpdate,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { platformGateway, type PlatformGateway } from "../data/gateway";
import { platformCopy } from "./messages";
type Snapshot = {
  uid: string;
  overview: PlatformOverview;
  clinics: PlatformClinic[];
  next: number | null;
  entries: PlatformAuditEntry[] | null;
  auditNext: number | null;
};
type Review = { clinic: PlatformClinic; requestId: string };
export function PlatformPanel({
  auth,
  uid,
  language,
  client,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
  client?: PlatformGateway;
}) {
  const api = useMemo(
      () => client ?? platformGateway(auth, uid),
      [client, auth, uid],
    ),
    t = platformCopy[language];
  const [data, setData] = useState<Snapshot | null>(null),
    [busy, setBusy] = useState(true),
    [failure, setFailure] = useState<"error" | "denied" | "conflict" | null>(
      null,
    ),
    [notice, setNotice] = useState(false),
    [review, setReview] = useState<Review | null>(null),
    [reason, setReason] = useState<PlatformModerationUpdate["reason"] | "">(""),
    [confirmed, setConfirmed] = useState(false),
    [validation, setValidation] = useState(false);
  const request = useRef<AbortController | null>(null),
    lock = useRef(false),
    reviewHeading = useRef<HTMLHeadingElement>(null);
  const visible = data?.uid === uid ? data : null;
  useUsageScreen("platform_admin");
  useEffect(() => {
    reviewHeading.current?.focus();
  }, [review]);
  function fail(error: unknown) {
    const outcome = safeOutcome(error);
    if (outcome === "permission") {
      setData(null);
      setReview(null);
      setFailure("denied");
    } else if (outcome === "conflict") {
      setData(null);
      setReview(null);
      setFailure("conflict");
    } else setFailure("error");
  }
  async function snapshot(signal: AbortSignal) {
    await api.access(signal);
    const [overview, page] = await Promise.all([
      api.overview(signal),
      api.clinics(undefined, signal),
    ]);
    if (!signal.aborted)
      setData({
        uid,
        overview,
        clinics: page.clinics,
        next: page.nextAfter,
        entries: null,
        auditNext: null,
      });
  }
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    lock.current = true;
    setBusy(true);
    setData(null);
    setFailure(null);
    setReview(null);
    setNotice(false);
    const finish = startUsageAction("platform_admin", "view_platform");
    void snapshot(controller.signal)
      .then(() => finish(controller.signal.aborted ? "cancelled" : "success"))
      .catch((error) => {
        finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
        if (!controller.signal.aborted) fail(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          lock.current = false;
          setBusy(false);
        }
      });
    return () => {
      controller.abort();
      finish("cancelled");
    };
    // The gateway and UID define the entire private request/cache scope.
  }, [api, uid]);
  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    const controller = request.current;
    if (lock.current || !controller || controller.signal.aborted) return;
    lock.current = true;
    setBusy(true);
    setFailure(null);
    setNotice(false);
    try {
      await operation(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally {
      if (!controller.signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  function open(clinic: PlatformClinic) {
    setReview({ clinic, requestId: crypto.randomUUID() });
    setReason("");
    setConfirmed(false);
    setValidation(false);
    setNotice(false);
  }
  const date = (stamp: number) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(stamp);
  const metrics = visible
    ? ([
        [t.accounts, visible.overview.registeredAccounts],
        [t.total, visible.overview.clinics],
        [t.published, visible.overview.publishedClinics],
        [t.paused, visible.overview.pausedClinics],
        [t.scheduled, visible.overview.scheduledAppointments],
        [t.checked, visible.overview.checkedInAppointments],
        [t.events, visible.overview.usageEventsLast24Hours],
      ] as const)
    : [];
  return (
    <section className="platform-admin" aria-busy={busy}>
      <h2>{t.title}</h2>
      <p>{t.intro}</p>
      {failure && <p role="alert">{t[failure]}</p>}
      {notice && <p role="status">{t.saved}</p>}
      {busy && <p role="status">{review ? t.pending : t.loading}</p>}
      <button
        type="button"
        className="secondary"
        disabled={busy || failure === "denied" || !!review}
        onClick={() => void run((signal) => snapshot(signal))}
      >
        {t.refresh}
      </button>
      {visible && (
        <>
          <p>
            {t.asOf}:{" "}
            <time
              dateTime={new Date(visible.overview.generatedAt).toISOString()}
            >
              {date(visible.overview.generatedAt)}
            </time>
          </p>
          <dl className="platform-metrics">
            {metrics.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{new Intl.NumberFormat(language).format(value)}</dd>
              </div>
            ))}
          </dl>
          <h3>{t.clinics}</h3>
          {!visible.clinics.length && <p>{t.empty}</p>}
          <ul className="platform-clinics">
            {visible.clinics.map((clinic) => (
              <li key={clinic.clinicId}>
                <h4>{clinic.name}</h4>
                <p>
                  {clinic.published ? t.ownerPublished : t.ownerPrivate} ·{" "}
                  {clinic.moderationStatus === "paused"
                    ? t.pausedState
                    : t.active}
                </p>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || !!review}
                  onClick={() => open(clinic)}
                >
                  {clinic.moderationStatus === "paused" ? t.resume : t.pause}
                </button>
              </li>
            ))}
          </ul>
          {visible.next !== null && (
            <button
              type="button"
              disabled={busy || !!review}
              onClick={() =>
                void run(async (signal) => {
                  const page = await api.clinics(visible.next!, signal);
                  if (!signal.aborted)
                    setData((current) =>
                      current?.uid === uid
                        ? {
                            ...current,
                            clinics: [...current.clinics, ...page.clinics],
                            next: page.nextAfter,
                          }
                        : null,
                    );
                })
              }
            >
              {t.more}
            </button>
          )}
          {review && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!reason || !confirmed) {
                  startUsageAction(
                    "platform_admin",
                    "moderate_clinic",
                  )("validation");
                  setValidation(true);
                  return;
                }
                setValidation(false);
                void run(async (signal) => {
                  await api.moderate(
                    review.clinic.clinicId,
                    {
                      status:
                        review.clinic.moderationStatus === "paused"
                          ? "active"
                          : "paused",
                      reason,
                      expectedVersion: review.clinic.moderationVersion,
                      requestId: review.requestId,
                    },
                    signal,
                  );
                  if (signal.aborted) return;
                  setReview(null);
                  await snapshot(signal);
                  if (!signal.aborted) setNotice(true);
                });
              }}
            >
              <fieldset disabled={busy}>
                <legend>
                  {review.clinic.moderationStatus === "paused"
                    ? t.reviewResume
                    : t.reviewPause}
                </legend>
                <h4 ref={reviewHeading} tabIndex={-1}>
                  {review.clinic.name}
                </h4>
                <p>{t.impact}</p>
                <label>
                  {t.reason}
                  <select
                    value={reason}
                    onChange={(event) => {
                      setReason(event.target.value as typeof reason);
                      setValidation(false);
                    }}
                  >
                    <option value="">{t.choose}</option>
                    <option value="quality_review">{t.quality}</option>
                    <option value="owner_request">{t.owner}</option>
                    <option value="security_review">{t.security}</option>
                    <option value="resolved">{t.resolved}</option>
                  </select>
                </label>
                <label className="consent">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => {
                      setConfirmed(event.target.checked);
                      setValidation(false);
                    }}
                  />
                  {t.confirm}
                </label>
                {validation && <p role="alert">{t.required}</p>}
                <div className="platform-review-actions">
                  <button type="submit">{t.save}</button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setReview(null)}
                  >
                    {t.cancel}
                  </button>
                </div>
              </fieldset>
            </form>
          )}
          <h3>{t.audit}</h3>
          {visible.entries === null ? (
            <button
              type="button"
              className="secondary"
              disabled={busy || !!review}
              onClick={() =>
                void run(async (signal) => {
                  const page = await api.audit(undefined, signal);
                  if (!signal.aborted)
                    setData((current) =>
                      current?.uid === uid
                        ? {
                            ...current,
                            entries: page.entries,
                            auditNext: page.nextAfter,
                          }
                        : null,
                    );
                })
              }
            >
              {t.audit}
            </button>
          ) : (
            <>
              {!visible.entries.length && <p>{t.noAudit}</p>}
              <ul className="platform-audit">
                {visible.entries.map((entry) => (
                  <li key={entry.id}>
                    <time dateTime={new Date(entry.occurredAt).toISOString()}>
                      {date(entry.occurredAt)}
                    </time>{" "}
                    ·{" "}
                    {visible.clinics.find(
                      (clinic) => clinic.clinicId === entry.clinicId,
                    )?.name ?? `${t.total} #${entry.clinicId}`}{" "}
                    · {entry.status === "paused" ? t.pausedState : t.active} ·{" "}
                    {
                      {
                        quality_review: t.quality,
                        owner_request: t.owner,
                        security_review: t.security,
                        resolved: t.resolved,
                      }[entry.reason]
                    }{" "}
                    · {t.version} {entry.version} · {t.by}{" "}
                    {entry.actorKey.slice(0, 8)}
                  </li>
                ))}
              </ul>
              {visible.auditNext !== null && (
                <button
                  type="button"
                  disabled={busy || !!review}
                  onClick={() =>
                    void run(async (signal) => {
                      const page = await api.audit(visible.auditNext!, signal);
                      if (!signal.aborted)
                        setData((current) =>
                          current?.uid === uid
                            ? {
                                ...current,
                                entries: [
                                  ...(current.entries ?? []),
                                  ...page.entries,
                                ],
                                auditNext: page.nextAfter,
                              }
                            : null,
                        );
                    })
                  }
                >
                  {t.more}
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
export default PlatformPanel;
