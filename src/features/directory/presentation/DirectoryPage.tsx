import { useUsageScreen } from "../../../core/analytics/use-screen";
import {
  recordUsage,
  startUsageAction,
  safeOutcome,
} from "../../../core/analytics/actions";
import { UsagePreferences } from "../../../core/analytics/UsagePreferences";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
const PublicAvailabilityPanel = lazy(() =>
  import("../../availability/presentation/PublicAvailabilityPanel").then(
    (module) => ({ default: module.PublicAvailabilityPanel }),
  ),
);
const PublicQueuePanel = lazy(() =>
  import("../../queue/presentation/QueuePanel").then((module) => ({
    default: module.PublicQueuePanel,
  })),
);
import type {
  PublicClinic,
  PublicClinicSummary,
} from "@aladdin/bookwell-contract/client";
import type { Language } from "../../../core/i18n/messages";
import {
  publicDirectoryGateway,
  type PublicDirectoryGateway,
  type DirectoryFilters,
} from "../data/gateway";
import { appPath, isClinicSlug } from "../routes";
import { directoryCopy } from "./messages";
const translated = (language: Language, primary: string, arabic: string) =>
  language === "ar" && arabic ? arabic : primary;
export function DirectoryPage({
  language,
  slug,
  client: supplied,
}: {
  language: Language;
  slug?: string;
  client?: PublicDirectoryGateway;
}) {
  const client = useMemo(
      () => supplied ?? publicDirectoryGateway(),
      [supplied],
    ),
    t = directoryCopy[language];
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.title = `${t.title} · Bookwell`;
  }, [language, t]);
  useUsageScreen("clinic_directory");
  return (
    <div className="app-shell directory-shell">
      <a className="skip-link" href="#main">
        {language === "ar" ? "انتقل إلى المحتوى" : "Skip to content"}
      </a>
      <header>
        <a className="brand" href={appPath(language, "clinics/")}>
          <img
            src={`${import.meta.env.BASE_URL}brand/bookwell.svg`}
            width="38"
            height="38"
            alt=""
          />
          Bookwell
        </a>
        <nav
          aria-label={language === "ar" ? "التنقل الرئيسي" : "Main navigation"}
        >
          <a
            className="language"
            onClick={() =>
              startUsageAction("clinic_directory", "switch_language")("success")
            }
            href={appPath(
              language === "en" ? "ar" : "en",
              `clinics/${slug ? encodeURIComponent(slug) + "/" : ""}`,
            )}
            lang={language === "en" ? "ar" : "en"}
          >
            {t.language}
          </a>
          <a className="button-link" href={appPath(language)}>
            {t.signin}
          </a>
        </nav>
      </header>
      <main id="main" className="directory-main">
        {slug !== undefined ? (
          <ClinicProfile
            key={slug}
            slug={slug}
            client={client}
            language={language}
          />
        ) : (
          <ClinicList client={client} language={language} />
        )}
      </main>
      <footer>
        <a href="https://booking.aladdinpop.com/">{t.about}</a>
        <a
          href={`https://booking.aladdinpop.com/${language === "ar" ? "ar/" : ""}privacy/`}
        >
          {t.privacy}
        </a>
        <UsagePreferences language={language} />
      </footer>
    </div>
  );
}
function ClinicList({
  client,
  language,
}: {
  client: PublicDirectoryGateway;
  language: Language;
}) {
  const t = directoryCopy[language],
    request = useRef<AbortController | null>(null),
    locked = useRef(false),
    pendingAction = useRef<ReturnType<typeof startUsageAction> | null>(null);
  const [filters, setFilters] = useState<DirectoryFilters>({
      specialty: "",
      location: "",
    }),
    [attempt, setAttempt] = useState(0),
    [clinics, setClinics] = useState<PublicClinicSummary[]>([]),
    [next, setNext] = useState<number | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(false),
    [failedMore, setFailedMore] = useState(false);
  useEffect(() => {
    const started = performance.now(),
      finish = pendingAction.current;
    pendingAction.current = null;
    const controller = new AbortController();
    request.current = controller;
    locked.current = true;
    setBusy(true);
    setError(false);
    setFailedMore(false);
    setClinics([]);
    setNext(null);
    void client
      .list(filters, undefined, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          recordUsage("load_complete", "clinic_directory", {
            outcome: "success",
            duration: performance.now() - started,
          });
          finish?.("success");
          setClinics(page.clinics);
          setNext(page.nextAfter);
        }
      })
      .catch((error) => {
        finish?.(controller.signal.aborted ? "cancelled" : safeOutcome(error));
        if (!controller.signal.aborted) {
          recordUsage("app_error", "clinic_directory", {
            outcome: safeOutcome(error),
          });
          setError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          locked.current = false;
          setBusy(false);
        }
      });
    return () => {
      controller.abort();
      finish?.("cancelled");
      request.current?.abort();
    };
  }, [client, filters, attempt]);
  async function more() {
    if (locked.current || next == null) return;
    const finish = startUsageAction("clinic_directory", "load_more_clinics");
    locked.current = true;
    setBusy(true);
    setError(false);
    setFailedMore(false);
    const controller = new AbortController();
    request.current = controller;
    try {
      const page = await client.list(filters, next, controller.signal);
      if (!controller.signal.aborted) {
        finish("success");
        setClinics((current) => [
          ...current,
          ...page.clinics.filter(
            (c) => !current.some((old) => old.clinicId === c.clinicId),
          ),
        ]);
        setNext(page.nextAfter);
      }
    } catch (error) {
      finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
      if (!controller.signal.aborted) {
        setError(true);
        setFailedMore(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <>
      <section className="directory-intro">
        <p className="eyebrow">Bookwell</p>
        <h1>{t.title}</h1>
        <p>{t.lead}</p>
      </section>
      <details className="directory-filter-panel">
        <summary>
          {t.filters}
          <span aria-hidden="true">⌄</span>
        </summary>
        <form
          className="directory-filters"
          id="directory-filter-form"
          onReset={() => {
            pendingAction.current = startUsageAction(
              "clinic_directory",
              "filter_clinics",
            );
            setFilters({ specialty: "", location: "" });
          }}
          aria-label={t.filter}
          onSubmit={(event) => {
            event.preventDefault();
            pendingAction.current = startUsageAction(
              "clinic_directory",
              "filter_clinics",
            );
            const data = new FormData(event.currentTarget);
            setFilters({
              specialty: String(data.get("specialty") || "").trim(),
              location: String(data.get("location") || "").trim(),
            });
          }}
        >
          <div>
            <label htmlFor="directory-specialty">{t.specialty}</label>
            <input
              id="directory-specialty"
              name="specialty"
              maxLength={80}
              autoComplete="off"
            />
          </div>
          <div>
            <label htmlFor="directory-location">{t.location}</label>
            <input
              id="directory-location"
              name="location"
              maxLength={160}
              autoComplete="off"
            />
          </div>
          <button type="submit">{t.filter}</button>
          <button className="text-button" type="reset">
            {t.reset}
          </button>
        </form>
      </details>
      <section
        aria-label={t.results}
        aria-busy={busy}
        className="directory-results"
      >
        {busy && !clinics.length && (
          <p role="status" className="directory-state">
            {t.loading}
          </p>
        )}
        {error && (
          <div className="directory-state">
            <p role="alert">
              {navigator.onLine === false ? t.offline : t.error}
            </p>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                failedMore ? void more() : setAttempt((n) => n + 1)
              }
            >
              {t.retry}
            </button>
          </div>
        )}
        {!busy && !error && !clinics.length && (
          <div className="directory-state">
            <h2>
              {filters.specialty || filters.location ? t.noMatches : t.empty}
            </h2>
            {filters.specialty || filters.location ? (
              <button
                type="reset"
                form="directory-filter-form"
                className="secondary"
              >
                {language === "ar" ? "عرض كل العيادات" : "Show all clinics"}
              </button>
            ) : (
              <a href={appPath(language)}>{t.manage}</a>
            )}
          </div>
        )}
        {!!clinics.length && (
          <>
            <p className="directory-count" role="status">
              {t.results}:{" "}
              {new Intl.NumberFormat(language).format(clinics.length)}
            </p>
            <ul className="directory-grid">
              {clinics.map((clinic) => (
                <li key={clinic.clinicId}>
                  <article className="directory-card">
                    <div className="clinic-symbol" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="28"
                        height="28"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                      >
                        <path d="M5 21V5h14v16M3 21h18M9 21v-5h6v5M9 9h6M12 6v6" />
                      </svg>
                    </div>
                    <p className="clinic-specialty">
                      {translated(
                        language,
                        clinic.specialty,
                        clinic.specialtyAr,
                      )}
                    </p>
                    <h2>
                      <a
                        href={appPath(
                          language,
                          `clinics/${encodeURIComponent(clinic.slug)}/`,
                        )}
                      >
                        {translated(language, clinic.name, clinic.nameAr)}
                      </a>
                    </h2>
                    <p className="clinic-location">
                      {translated(language, clinic.location, clinic.locationAr)}
                    </p>
                    <a
                      className="clinic-profile-link"
                      aria-label={`${t.profile}: ${translated(language, clinic.name, clinic.nameAr)}`}
                      href={appPath(
                        language,
                        `clinics/${encodeURIComponent(clinic.slug)}/`,
                      )}
                    >
                      {t.profile}
                      <span aria-hidden="true">
                        {" "}
                        {language === "ar" ? "←" : "→"}
                      </span>
                    </a>
                  </article>
                </li>
              ))}
            </ul>
          </>
        )}
        {next != null && !failedMore && (
          <button
            type="button"
            className="secondary directory-more"
            disabled={busy}
            onClick={() => void more()}
          >
            {busy ? t.loading : t.more}
          </button>
        )}
      </section>
    </>
  );
}
function ClinicProfile({
  slug,
  client,
  language,
}: {
  slug: string;
  client: PublicDirectoryGateway;
  language: Language;
}) {
  const [profile, setProfile] = useState<PublicClinic | null>(null),
    [failed, setFailed] = useState(false),
    [notFound, setNotFound] = useState(!isClinicSlug(slug)),
    [attempt, setAttempt] = useState(0);
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const t = directoryCopy[language];
  useEffect(() => {
    if (!isClinicSlug(slug)) return;
    const started = performance.now();
    const controller = new AbortController();
    setProfile(null);
    setFailed(false);
    setNotFound(false);
    void client
      .profile(slug, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          recordUsage("load_complete", "clinic_directory", {
            action: "view_clinic",
            outcome: "success",
            duration: performance.now() - started,
          });
          setProfile(result);
          document.title = `${translated(language, result.profile.name, result.profile.nameAr)} · Bookwell`;
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          recordUsage("app_error", "clinic_directory", {
            action: "view_clinic",
            outcome: safeOutcome(error),
          });
          if (
            (error as { response?: { status: number } })?.response?.status ===
            404
          )
            setNotFound(true);
          else setFailed(true);
        }
      });
    return () => controller.abort();
  }, [client, slug, attempt, language]);
  const p = profile?.profile;
  return (
    <>
      <a className="directory-back" href={appPath(language, "clinics/")}>
        {language === "ar" ? "→" : "←"} {t.back}
      </a>
      {notFound ? (
        <div className="directory-state">
          <h1>{t.unavailable}</h1>
        </div>
      ) : failed ? (
        <div className="directory-state">
          <h1>{t.profileError}</h1>
          <p role="alert">
            {navigator.onLine === false ? t.offline : t.profileError}
          </p>
          <button
            className="secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t.retry}
          </button>
        </div>
      ) : !profile || !p ? (
        <p role="status" className="directory-state">
          {t.profileLoading}
        </p>
      ) : (
        <article className="clinic-public-profile">
          <p className="clinic-specialty">
            {translated(language, p.specialty, p.specialtyAr)}
          </p>
          <h1>{translated(language, p.name, p.nameAr)}</h1>
          <p className="profile-location">
            {translated(language, p.location, p.locationAr)}
          </p>
          <p className="hint">{t.publicDetails}</p>
          {(p.description || p.descriptionAr) && (
            <p className="profile-description">
              {translated(language, p.description, p.descriptionAr)}
            </p>
          )}
          {(p.publicEmail || p.publicPhone) && (
            <section className="clinic-contact" aria-label={t.contact}>
              <h2>{t.contact}</h2>
              {p.publicPhone && (
                <p>
                  {t.phone}:{" "}
                  <a href={`tel:${p.publicPhone.replace(/[ ().-]/g, "")}`}>
                    <bdi>{p.publicPhone}</bdi>
                  </a>
                </p>
              )}
              {p.publicEmail && (
                <p>
                  {t.email}:{" "}
                  <a
                    href={`mailto:${encodeURIComponent(p.publicEmail).replace("%40", "@")}`}
                  >
                    <bdi>{p.publicEmail}</bdi>
                  </a>
                </p>
              )}
            </section>
          )}
          <p className="hint">
            {t.zone}: <bdi>{profile.timezone}</bdi>
          </p>
          <details
            className="public-availability"
            onToggle={(event) => setQueueOpen(event.currentTarget.open)}
          >
            <summary>
              {language === "ar" ? "في العيادة الآن" : "At the clinic now"}
            </summary>
            {queueOpen && (
              <Suspense fallback={<p role="status">{t.loading}</p>}>
                <PublicQueuePanel
                  slug={profile.slug}
                  zone={profile.timezone}
                  language={language}
                />
              </Suspense>
            )}
          </details>
          <details
            className="public-availability"
            onToggle={(event) => setAvailabilityOpen(event.currentTarget.open)}
          >
            <summary>
              {language === "ar"
                ? "أوقات المواعيد المتاحة"
                : "Available appointment times"}
            </summary>
            {availabilityOpen && (
              <Suspense fallback={<p role="status">{t.loading}</p>}>
                <PublicAvailabilityPanel
                  key={profile.slug}
                  clinic={profile}
                  language={language}
                />
              </Suspense>
            )}
          </details>
        </article>
      )}
    </>
  );
}
