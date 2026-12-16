import { lazy, Suspense, useEffect, useState } from "react";
import type { Language } from "../../core/i18n/messages";
import { UsagePreferences } from "../../core/analytics/UsagePreferences";
import { InstallGuide } from "../install/InstallGuide";
import { appPath } from "../directory/routes";
const AuthEntry = lazy(() => import("../auth/AuthEntry"));
/** Public patient entry. Drafts stay local; sign-in, age and privacy precede Send. */
export function PatientEntry() {
  const [language, setLanguage] = useState<Language>(
    /^\/(?:app\/)?ar\//.test(location.pathname) ? "ar" : "en",
  );
  const [destination, setDestination] = useState<
    "home" | "patient_ai" | "clinic_management" | "appointments"
  >("home");
  const [draft, setDraft] = useState("");
  const ar = language === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  useEffect(() => {
    if (destination !== "home") return;
    document.documentElement.lang = language;
    document.documentElement.dir = ar ? "rtl" : "ltr";
    document.title = t(
      "Bookwell · Easy booking with AI",
      "Bookwell · احجز بسهولة مع الذكاء الاصطناعي",
    );
  }, [language, destination, ar]);
  if (destination !== "home")
    return (
      <>
        <button
          className="patient-back"
          type="button"
          onClick={() => setDestination("home")}
        >
          {t("Back to booking", "العودة إلى الحجز")}
        </button>
        <Suspense fallback={<p role="status">Bookwell…</p>}>
          <AuthEntry
            invitation={null}
            booking={null}
            purpose={destination}
            initialAiMessage={destination === "patient_ai" ? draft : ""}
            initialLanguage={language}
          />
        </Suspense>
      </>
    );
  return (
    <div className="app-shell patient-first-shell" dir={ar ? "rtl" : "ltr"}>
      <a className="skip-link" href="#main">
        {t("Skip to booking", "انتقل إلى الحجز")}
      </a>
      <header>
        <a className="brand" href={appPath(language)} aria-label="Bookwell">
          <img
            src={`${import.meta.env.BASE_URL}brand/bookwell.svg`}
            width="38"
            height="38"
            alt=""
          />
          Bookwell
        </a>
        <button
          className="language"
          type="button"
          onClick={() => setLanguage(ar ? "en" : "ar")}
          lang={ar ? "en" : "ar"}
        >
          {ar ? "English" : "العربية"}
        </button>
      </header>
      <main id="main" className="patient-first-main">
        <section className="patient-first-intro">
          <p className="eyebrow">
            {t("YOUR NEXT APPOINTMENT", "موعدك القادم")}
          </p>
          <h1>
            {t("A little help. An easier booking.", "مساعدة بسيطة. وحجز أسهل.")}
          </h1>
          <p>
            {t(
              "Tell us what you need. Review the choices, then confirm your appointment.",
              "أخبرنا بما تحتاجه. راجع الخيارات، ثم أكّد موعدك.",
            )}
          </p>
        </section>
        <section className="patient-ai-card" aria-labelledby="patient-ai-title">
          <h2 id="patient-ai-title">
            <span aria-hidden="true">✦</span>{" "}
            {t("Book with AI", "احجز بمساعدة الذكاء الاصطناعي")}
          </h2>
          <label htmlFor="patient-booking-request">
            {t("What are you looking for?", "ما الموعد الذي تبحث عنه؟")}
          </label>
          <textarea
            id="patient-booking-request"
            maxLength={500}
            rows={2}
            dir="auto"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t(
              "Find a clinic with an available time tomorrow",
              "ابحث عن عيادة لديها موعد متاح غدًا",
            )}
          />
          <button
            type="button"
            className="patient-ai-entry"
            onClick={() => setDestination("patient_ai")}
          >
            {t("Ask Bookwell AI", "اسأل مساعد Bookwell")}{" "}
            <span aria-hidden="true">{ar ? "←" : "→"}</span>
          </button>
          <p>
            {t(
              "You review every suggestion. Provider and privacy details appear before sending. Keep health and contact details out of your request.",
              "تراجع كل اقتراح بنفسك. تظهر معلومات المزوّد والخصوصية قبل الإرسال. لا تكتب معلومات صحية أو بيانات اتصال.",
            )}
          </p>
        </section>
        <nav
          className="patient-direct-actions"
          aria-label={t("Booking options", "خيارات الحجز")}
        >
          <a className="browse-link" href={appPath(language, "clinics/")}>
            {t("Browse clinics", "تصفح العيادات")}
          </a>
          <button
            className="secondary"
            type="button"
            onClick={() => setDestination("appointments")}
          >
            {t("My appointments", "مواعيدي")}
          </button>
        </nav>
        <InstallGuide language={language} />
        <UsagePreferences language={language} />
      </main>
      <footer className="patient-clinic-entry">
        <button
          type="button"
          className="secondary"
          onClick={() => setDestination("clinic_management")}
        >
          {t("Sign in to manage your clinic", "سجّل الدخول لإدارة عيادتك")}
        </button>
      </footer>
    </div>
  );
}
