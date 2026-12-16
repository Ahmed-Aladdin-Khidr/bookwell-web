import { IphoneInstallGuide } from "./IphoneInstallGuide";
import { useEffect, useState } from "react";
import type { Language } from "../../core/i18n/messages";
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
export function InstallGuide({ language }: { language: Language }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null),
    [installed, setInstalled] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.("(display-mode: standalone)");
    const update = () =>
      setInstalled(
        Boolean(media?.matches) ||
          (navigator as Navigator & { standalone?: boolean }).standalone ===
            true,
      );
    const ready = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const done = () => {
      setInstalled(true);
      setPrompt(null);
    };
    update();
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    media?.addEventListener("change", update);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
      media?.removeEventListener("change", update);
    };
  }, []);
  if (installed) return null;
  const ar = language === "ar";
  return (
    <section
      className="install-options"
      aria-label={ar ? "احصل على Bookwell" : "Get Bookwell"}
    >
      <nav
        className="install-quick-links"
        aria-label={ar ? "خيارات التثبيت" : "Installation options"}
      >
        <a
          href={`https://bookwell.aladdinpop.com${ar ? "/ar" : ""}/downloads/#android`}
        >
          {ar ? "تنزيل Android" : "Android download"}
        </a>
        <button
          type="button"
          onClick={() => {
            const guide = document.getElementById("iphone-install-guide");
            if (guide instanceof HTMLDetailsElement) {
              guide.open = true;
              guide.scrollIntoView?.({
                behavior: window.matchMedia?.(
                  "(prefers-reduced-motion: reduce)",
                ).matches
                  ? "auto"
                  : "smooth",
                block: "start",
              });
            }
          }}
        >
          {ar ? "تثبيت على آيفون — بالصور" : "Install on iPhone — pictures"}
        </button>
      </nav>
      <details className="install-guide" id="iphone-install-guide">
        <summary>
          {ar ? "إضافة Bookwell إلى جهازك" : "Install Bookwell"}
        </summary>
        <div>
          <p>
            {ar
              ? "افتح Bookwell مباشرة من الشاشة الرئيسية. يلزم الاتصال بالإنترنت لإدارة العيادة."
              : "Open Bookwell from your home screen. Clinic work needs an internet connection."}
          </p>
          {prompt && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (busy) return;
                setBusy(true);
                try {
                  await prompt.prompt();
                  const choice = await prompt.userChoice;
                  if (choice.outcome === "accepted") setInstalled(true);
                } catch {
                  /* Keep browser instructions available. */
                } finally {
                  setPrompt(null);
                  setBusy(false);
                }
              }}
            >
              {ar ? "إضافة التطبيق" : "Install app"}
            </button>
          )}
          <IphoneInstallGuide language={language} />
          <p>
            {ar
              ? "Android والكمبيوتر: استخدم خيار تثبيت التطبيق في قائمة المتصفح إذا كان متاحًا."
              : "Android and desktop: use Install app in your browser menu when available."}
          </p>
        </div>
      </details>
    </section>
  );
}
