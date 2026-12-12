import { bookingHref } from "../../appointments/intent";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PublicClinic,
  PublicSlot,
} from "@aladdin/bookwell-contract/client";
import type { Language } from "../../../core/i18n/messages";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import {
  publicAvailabilityGateway,
  type PublicAvailabilityGateway,
} from "../data/gateway";
import { availabilityCopy } from "./messages";
import { SlotList } from "./SlotList";
export function PublicAvailabilityPanel({
  clinic,
  language,
  client: supplied,
}: {
  clinic: PublicClinic;
  language: Language;
  client?: PublicAvailabilityGateway;
}) {
  const client = useMemo(
      () => supplied ?? publicAvailabilityGateway(),
      [supplied],
    ),
    t = availabilityCopy[language];
  const [slots, setSlots] = useState<PublicSlot[]>([]),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(true),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null),
    lock = useRef(false);
  useUsageScreen("clinic_availability");
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    setSlots([]);
    setNext(null);
    void client
      .list(clinic.slug, undefined, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setSlots(page.slots);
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
  }, [client, clinic.slug, attempt]);
  useEffect(() => () => request.current?.abort(), []);
  async function more() {
    if (lock.current || !next) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    const controller = new AbortController();
    request.current = controller;
    try {
      const page = await client.list(clinic.slug, next, controller.signal);
      if (!controller.signal.aborted) {
        setSlots((old) => [
          ...old,
          ...page.slots.filter(
            (slot) => !old.some((item) => item.id === slot.id),
          ),
        ]);
        setNext(page.nextAfter);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        lock.current = false;
      }
    }
  }
  return (
    <section
      className="availability-panel"
      aria-label={t.available}
      aria-busy={busy}
    >
      <p className="hint">
        {t.zone}: <bdi>{clinic.timezone}</bdi>
      </p>
      {busy && !slots.length && <p role="status">{t.loading}</p>}
      {failed && (
        <div>
          <p role="alert">{t.error}</p>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => (next ? void more() : setAttempt((n) => n + 1))}
          >
            {t.retry}
          </button>
        </div>
      )}
      {!busy && !failed && !slots.length && <p>{t.empty}</p>}
      <SlotList
        slots={slots}
        language={language}
        timeZone={clinic.timezone}
        publicAction={(slot) => (
          <a
            className="booking-link"
            href={bookingHref(language, clinic.slug, slot.id)}
          >
            {language === "ar" ? "اختيار هذا الموعد" : "Choose this time"}
          </a>
        )}
      />
      {next && !failed && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => void more()}
        >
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
