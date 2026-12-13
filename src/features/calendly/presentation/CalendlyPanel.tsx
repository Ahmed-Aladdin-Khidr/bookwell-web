import { useEffect, useMemo, useRef, useState } from "react";
import type { CalendlyConnection } from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import {
  calendlyGateway,
  type CalendlyGateway,
  validateProviderNavigation,
} from "../data/gateway";
import {
  saveCalendlyReturn,
  clearCalendlyReturn,
} from "../data/return-context";
const copy = {
  en: {
    title: "Your Calendly connection",
    help: "Optional: connect your own Calendly account. This step reads your Calendly identity only. It does not share patient details or create calendar bookings.",
    loading: "Loading connection…",
    error:
      "The connection could not be updated. Refresh its status before trying again.",
    refresh: "Refresh status",
    connect: "Connect Calendly",
    finish: "Finish connecting",
    disconnect: "Disconnect Calendly",
    confirm: "Confirm disconnect",
    cancel: "Keep connection",
    confirmText: "Disconnect your Calendly account from this clinic?",
    pending: "Return from Calendly, then finish connecting here.",
    cleanup: "Disconnected locally. Provider cleanup is still pending.",
    not_connected: "Not connected",
    authorizing: "Waiting for Calendly approval",
    pending_confirmation: "Ready for your confirmation",
    connected: "Connected",
    reconnect_required: "Reconnect required",
  },
  ar: {
    title: "ربط حسابك في Calendly",
    help: "اختياري: اربط حسابك الخاص في Calendly. تقرأ هذه الخطوة هوية حسابك فقط، ولا تشارك بيانات المرضى أو تنشئ حجوزات في التقويم.",
    loading: "جارٍ تحميل حالة الربط…",
    error: "تعذر تحديث الربط. حدّث الحالة قبل المحاولة مرة أخرى.",
    refresh: "تحديث الحالة",
    connect: "ربط Calendly",
    finish: "إكمال الربط",
    disconnect: "فصل Calendly",
    confirm: "تأكيد الفصل",
    cancel: "الاحتفاظ بالربط",
    confirmText: "هل تريد فصل حساب Calendly عن هذه العيادة؟",
    pending: "ارجع من Calendly ثم أكمل الربط هنا.",
    cleanup:
      "تم الفصل محليًا. لا يزال إلغاء صلاحية الوصول لدى المزود قيد الانتظار.",
    not_connected: "غير مرتبط",
    authorizing: "بانتظار موافقة Calendly",
    pending_confirmation: "جاهز لتأكيدك",
    connected: "مرتبط",
    reconnect_required: "يلزم إعادة الربط",
  },
};
export function CalendlyPanel({
  auth,
  uid,
  clinicId,
  language,
  client: supplied,
  navigate = defaultNavigate,
}: {
  auth: AuthGateway;
  uid: string;
  clinicId: number;
  language: Language;
  client?: CalendlyGateway;
  navigate?: (url: string) => void;
}) {
  const client = useMemo(
    () => supplied ?? calendlyGateway(auth, uid, clinicId),
    [auth, uid, clinicId, supplied],
  );
  return (
    <Connection
      key={`${uid}:${clinicId}`}
      client={client}
      uid={uid}
      clinicId={clinicId}
      language={language}
      navigate={navigate}
    />
  );
}
function defaultNavigate(url: string) {
  window.location.assign(url);
}
function Connection({
  client,
  uid,
  clinicId,
  language,
  navigate,
}: {
  client: CalendlyGateway;
  uid: string;
  clinicId: number;
  language: Language;
  navigate: (url: string) => void;
}) {
  useUsageScreen("clinician_integrations", true);
  const t = copy[language],
    current = useRef(client);
  current.current = client;
  const [snapshot, setSnapshot] = useState<{
      client: CalendlyGateway;
      value: CalendlyConnection;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0),
    [confirmVersion, setConfirmVersion] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null),
    locked = useRef(false),
    commands = useRef(new Map<string, string>());
  const data = snapshot?.client === client ? snapshot.value : null;
  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    locked.current = true;
    setBusy(true);
    setFailed(false);
    setSnapshot(null);
    setConfirmVersion(null);
    commands.current.clear();
    void client
      .load(request.signal)
      .then((value) => {
        if (!request.signal.aborted && current.current === client)
          setSnapshot({ client, value });
      })
      .catch(() => {
        if (!request.signal.aborted && current.current === client)
          setFailed(true);
      })
      .finally(() => {
        if (!request.signal.aborted && current.current === client) {
          locked.current = false;
          setBusy(false);
        }
      });
    return () => {
      request.abort();
      controller.current?.abort();
    };
  }, [client, attempt]);
  async function run(action: "begin" | "complete" | "disconnect") {
    if (locked.current || !data || failed) return;
    if (action === "disconnect" && confirmVersion !== data.version) return;
    locked.current = true;
    setBusy(true);
    const request = new AbortController();
    controller.current = request;
    const commandKey = `${action}:${data.version}`;
    let requestId = commands.current.get(commandKey);
    if (!requestId) {
      requestId = crypto.randomUUID();
      commands.current.set(commandKey, requestId);
    }
    try {
      if (action === "begin") {
        const result = await client.begin(
          { confirmConnect: true, requestId },
          request.signal,
        );
        if (!request.signal.aborted && current.current === client) {
          if (!validateProviderNavigation(result))
            throw Error("invalid_provider_destination");
          saveCalendlyReturn(uid, clinicId);
          navigate(result.authorizationUrl);
        }
      } else {
        const value =
          action === "complete"
            ? await client.complete(
                { confirmConnection: true, requestId },
                request.signal,
              )
            : await client.disconnect(
                {
                  confirmDisconnect: true,
                  expectedVersion: data.version,
                  requestId,
                },
                request.signal,
              );
        if (!request.signal.aborted && current.current === client) {
          setSnapshot({ client, value });
          setConfirmVersion(null);
          if (value.status === "connected" || value.status === "not_connected")
            clearCalendlyReturn();
        }
      }
    } catch {
      if (!request.signal.aborted && current.current === client) {
        setSnapshot(null);
        setConfirmVersion(null);
        setFailed(true);
      }
    } finally {
      if (!request.signal.aborted && current.current === client) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <section aria-label={t.title} aria-busy={busy}>
      <h4>{t.title}</h4>
      <p>{t.help}</p>
      {failed ? (
        <p role="alert">{t.error}</p>
      ) : data ? (
        <>
          <p role="status">{t[data.status]}</p>
          {data.providerName && (
            <p>
              <bdi>{data.providerName}</bdi>
            </p>
          )}
          {data.providerEmail && (
            <p style={{ overflowWrap: "anywhere" }}>
              <bdi>{data.providerEmail}</bdi>
            </p>
          )}
          {data.revocationPending && <p>{t.cleanup}</p>}
          {data.status === "authorizing" && <p>{t.pending}</p>}
        </>
      ) : (
        <p role="status">{t.loading}</p>
      )}
      <div className="calendly-actions">
        <button
          className="secondary"
          disabled={busy}
          onClick={() => setAttempt((v) => v + 1)}
        >
          {t.refresh}
        </button>
        {data && !failed && (
          <>
            {["not_connected", "reconnect_required", "authorizing"].includes(
              data.status,
            ) && (
              <button disabled={busy} onClick={() => void run("begin")}>
                {t.connect}
              </button>
            )}
            {data.status === "pending_confirmation" && (
              <button disabled={busy} onClick={() => void run("complete")}>
                {t.finish}
              </button>
            )}
            {data.status !== "not_connected" &&
              (confirmVersion === data.version ? (
                <div className="calendly-confirmation">
                  <p>{t.confirmText}</p>
                  <button
                    disabled={busy}
                    onClick={() => void run("disconnect")}
                  >
                    {t.confirm}
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setConfirmVersion(null)}
                  >
                    {t.cancel}
                  </button>
                </div>
              ) : (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => setConfirmVersion(data.version)}
                >
                  {t.disconnect}
                </button>
              ))}
          </>
        )}
      </div>
    </section>
  );
}
