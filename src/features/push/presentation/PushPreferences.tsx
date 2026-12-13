import { useEffect, useRef, useState } from "react";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { startUsageAction } from "../../../core/analytics/actions";
import { pushGateway } from "../data/gateway";
import { actorKey, browserPushDevice, deviceStore } from "../data/device";
import { PushCoordinator } from "../domain/coordinator";
const copy = {
  en: {
    title: "Push notifications",
    intro:
      "Get a discreet update on this device. Patient and appointment details stay inside the signed-in app.",
    unavailable:
      "Push is not available here yet. You can still check your in-app notifications.",
    iphone: "On iPhone or iPad, add Bookwell to your home screen first.",
    blocked:
      "Notifications are blocked in your browser settings. You can change that choice there.",
    enable: "Enable on this device",
    update: "Update notification language",
    disable: "Turn off on this device",
    test: "Send a test notification",
    on: "Enabled on this device.",
    off: "Off on this device.",
    queued: "Test requested. Delivery depends on your browser and connection.",
    failed: "This change could not be confirmed. Refresh and try again.",
    refresh: "Refresh preferences",
    loading: "Checking notification preferences…",
    denied:
      "Notification permission was not granted. You can keep using the app without push.",
  },
  ar: {
    title: "الإشعارات الفورية",
    intro:
      "احصل على تنبيه مختصر على هذا الجهاز. تبقى تفاصيل المرضى والمواعيد داخل التطبيق بعد تسجيل الدخول.",
    unavailable:
      "الإشعارات الفورية غير متاحة هنا بعد. يمكنك متابعة إشعاراتك داخل التطبيق.",
    iphone: "على iPhone أوiPad، أضف Bookwell إلى الشاشة الرئيسية أولًا.",
    blocked:
      "الإشعارات محظورة في إعدادات المتصفح. يمكنك تغيير اختيارك من هناك.",
    enable: "تفعيلها على هذا الجهاز",
    update: "تحديث لغة الإشعارات",
    disable: "إيقافها على هذا الجهاز",
    test: "إرسال إشعار تجريبي",
    on: "مفعّلة على هذا الجهاز.",
    off: "متوقفة على هذا الجهاز.",
    queued: "طُلب إرسال الإشعار التجريبي. يعتمد وصوله على المتصفح والاتصال.",
    failed: "تعذر تأكيد التغيير. حدّث التفضيلات وحاول مرة أخرى.",
    refresh: "تحديث التفضيلات",
    loading: "جارٍ التحقق من تفضيلات الإشعارات…",
    denied:
      "لم يُمنح إذن الإشعارات. يمكنك متابعة استخدام التطبيق دون إشعارات فورية.",
  },
};
type Status = Awaited<ReturnType<PushCoordinator["status"]>>;
export function PushPreferences({
  auth,
  uid,
  language,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
}) {
  const [open, setOpen] = useState(false);
  useUsageScreen("push_settings", open);
  return (
    <details
      className="push-preferences"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{copy[language].title}</summary>
      {open && (
        <PreferencesSession
          key={uid}
          auth={auth}
          uid={uid}
          language={language}
        />
      )}
    </details>
  );
}
function PreferencesSession({
  auth,
  uid,
  language,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
}) {
  const [status, setStatus] = useState<Status | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState<"queued" | "failed" | "denied" | null>(null),
    [attempt, setAttempt] = useState(0);
  const controller = useRef<PushCoordinator | null>(null),
    active = useRef(true),
    request = useRef<AbortController | null>(null),
    locked = useRef(false),
    t = copy[language];
  useEffect(() => {
    active.current = true;
    const abort = new AbortController();
    request.current = abort;
    controller.current = null;
    setStatus(null);
    setNotice(null);
    void actorKey(uid)
      .then(async (actor) => {
        if (!active.current || abort.signal.aborted) return;
        const coordinator = new PushCoordinator(
          actor,
          pushGateway(auth, uid),
          browserPushDevice,
          deviceStore,
        );
        controller.current = coordinator;
        const value = await coordinator.status(abort.signal);
        if (active.current && !abort.signal.aborted) setStatus(value);
      })
      .catch(() => {
        if (active.current && !abort.signal.aborted) setNotice("failed");
      });
    return () => {
      active.current = false;
      abort.abort();
      request.current?.abort();
    };
  }, [auth, uid, attempt]);
  async function act(action: "enable" | "disable" | "test") {
    if (locked.current || !controller.current) return;
    locked.current = true;
    setBusy(true);
    setNotice(null);
    const outcome = startUsageAction(
      "push_settings",
      action === "enable"
        ? "enable_push"
        : action === "disable"
          ? "disable_push"
          : "test_push",
    );
    const abort = new AbortController();
    request.current = abort;
    try {
      if (action === "enable")
        await controller.current.enable(language, abort.signal);
      else if (action === "disable")
        await controller.current.disable(abort.signal);
      else await controller.current.test(abort.signal);
      const value = await controller.current.status(abort.signal);
      if (active.current && !abort.signal.aborted) {
        setStatus(value);
        if (action === "test") setNotice("queued");
        outcome("success");
      }
    } catch (error) {
      if (active.current && !abort.signal.aborted) {
        const denied =
          error instanceof Error && error.message === "push_permission_denied";
        setNotice(denied ? "denied" : "failed");
        outcome(denied ? "cancelled" : "unavailable");
      }
    } finally {
      locked.current = false;
      if (active.current && !abort.signal.aborted) setBusy(false);
    }
  }
  return (
    <div aria-busy={busy}>
      <p>{t.intro}</p>
      {!status && !notice && <p role="status">{t.loading}</p>}
      {status && (
        <>
          {!status.available ? (
            <>
              <p>{t.unavailable}</p>
              <p>{t.iphone}</p>
            </>
          ) : (
            <>
              <p>{status.installation?.enabled ? t.on : t.off}</p>
              {status.permission === "denied" ? (
                <p>{t.blocked}</p>
              ) : !status.installation?.enabled ||
                status.installation.language !== language ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act("enable")}
                >
                  {status.installation?.enabled ? t.update : t.enable}
                </button>
              ) : null}
              {status.installation?.enabled && (
                <>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => void act("disable")}
                  >
                    {t.disable}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy || status.permission !== "granted"}
                    onClick={() => void act("test")}
                  >
                    {t.test}
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
      {notice && (
        <p role={notice === "failed" ? "alert" : "status"}>{t[notice]}</p>
      )}
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={() => setAttempt((value) => value + 1)}
      >
        {t.refresh}
      </button>
    </div>
  );
}
