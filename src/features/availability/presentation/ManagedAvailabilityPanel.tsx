import { useEffect, useRef, useState } from "react";
import type {
  ClinicMembership,
  ManagedSlot,
  SlotCreate,
  StaffMember,
} from "@aladdin/bookwell-contract/client";
import type { Language } from "../../../core/i18n/messages";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import type { ManagedAvailabilityGateway } from "../data/gateway";
import { availabilityCopy } from "./messages";
import { SlotList } from "./SlotList";
import { SlotForm } from "./SlotForm";
export function ManagedAvailabilityPanel({
  clinic,
  accountId,
  language,
  client,
}: {
  clinic: ClinicMembership;
  accountId: number;
  language: Language;
  client: ManagedAvailabilityGateway;
}) {
  const t = availabilityCopy[language];
  const [slots, setSlots] = useState<ManagedSlot[]>([]),
    [next, setNext] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState<ManagedSlot | null>(null),
    [feedback, setFeedback] = useState<string | null>(null);
  const [members, setMembers] = useState<StaffMember[]>([]),
    [teamNext, setTeamNext] = useState<number | null>(null),
    [teamBusy, setTeamBusy] = useState(false),
    [teamFailed, setTeamFailed] = useState(false);
  const read = useRef<AbortController | null>(null),
    write = useRef<AbortController | null>(null),
    team = useRef<AbortController | null>(null),
    readLock = useRef(false),
    writeLock = useRef(false),
    teamLock = useRef(false),
    heading = useRef<HTMLElement>(null),
    keep = useRef<HTMLButtonElement>(null),
    restore = useRef<HTMLButtonElement | null>(null);
  const canCreate =
    clinic.isOwner ||
    clinic.role === "practitioner" ||
    clinic.role === "dentist";
  useUsageScreen("clinic_availability");
  useEffect(() => {
    const controller = new AbortController();
    read.current = controller;
    readLock.current = true;
    setLoading(true);
    setFailed(false);
    setSlots([]);
    setNext(null);
    void client
      .list(clinic.clinicId, undefined, controller.signal)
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
          setLoading(false);
          readLock.current = false;
        }
      });
    return () => {
      controller.abort();
      read.current?.abort();
    };
  }, [client, clinic.clinicId, attempt]);
  useEffect(() => {
    if (!clinic.isOwner) return;
    const controller = new AbortController();
    team.current = controller;
    teamLock.current = true;
    setTeamBusy(true);
    setTeamFailed(false);
    setMembers([]);
    setTeamNext(null);
    void client
      .practitioners(clinic.clinicId, undefined, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setMembers(page.members);
          setTeamNext(page.nextAfter);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setTeamFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTeamBusy(false);
          teamLock.current = false;
        }
      });
    return () => {
      controller.abort();
      team.current?.abort();
    };
  }, [client, clinic.clinicId, clinic.isOwner]);
  useEffect(
    () => () => {
      write.current?.abort();
      read.current?.abort();
      team.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (confirm) keep.current?.focus();
    else if (restore.current) {
      if (restore.current.isConnected && !restore.current.disabled)
        restore.current.focus();
      else heading.current?.focus();
    }
  }, [confirm]);
  async function more() {
    if (readLock.current || !next) return;
    readLock.current = true;
    setLoading(true);
    setFailed(false);
    const controller = new AbortController();
    read.current = controller;
    try {
      const page = await client.list(clinic.clinicId, next, controller.signal);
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
        readLock.current = false;
        setLoading(false);
      }
    }
  }
  async function moreTeam() {
    if (teamLock.current) return;
    teamLock.current = true;
    setTeamBusy(true);
    setTeamFailed(false);
    const controller = new AbortController();
    team.current = controller;
    try {
      const page = await client.practitioners(
        clinic.clinicId,
        teamNext ?? undefined,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setMembers((old) => [
          ...old,
          ...page.members.filter(
            (member) =>
              !old.some((item) => item.accountId === member.accountId),
          ),
        ]);
        setTeamNext(page.nextAfter);
      }
    } catch {
      if (!controller.signal.aborted) setTeamFailed(true);
    } finally {
      if (!controller.signal.aborted) {
        teamLock.current = false;
        setTeamBusy(false);
      }
    }
  }
  async function save(input: SlotCreate) {
    if (writeLock.current) throw new DOMException("", "AbortError");
    writeLock.current = true;
    setBusy(true);
    setFeedback(null);
    const controller = new AbortController();
    write.current = controller;
    try {
      const slot = await client.create(
        clinic.clinicId,
        input,
        controller.signal,
      );
      if (controller.signal.aborted) throw new DOMException("", "AbortError");
      setSlots((old) =>
        [...old.filter((item) => item.id !== slot.id), slot].sort(
          (a, b) => a.startsAt - b.startsAt || a.id.localeCompare(b.id),
        ),
      );
      setFeedback(t.saved);
      return slot;
    } finally {
      writeLock.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function withdraw() {
    if (!confirm || writeLock.current) return;
    writeLock.current = true;
    setBusy(true);
    setFeedback(null);
    const controller = new AbortController();
    write.current = controller;
    const finish = startUsageAction("clinic_availability", "cancel_slot");
    try {
      const slot = await client.cancel(
        clinic.clinicId,
        confirm.id,
        controller.signal,
      );
      finish(controller.signal.aborted ? "cancelled" : "success");
      if (!controller.signal.aborted) {
        setSlots((old) =>
          old.map((item) => (item.id === slot.id ? slot : item)),
        );
        setConfirm(null);
        setFeedback(t.withdrawn);
      }
    } catch (error) {
      const outcome = controller.signal.aborted
        ? "cancelled"
        : safeOutcome(error);
      finish(outcome);
      if (!controller.signal.aborted)
        setFeedback(outcome === "conflict" ? t.conflict : t.failed);
    } finally {
      writeLock.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section
      className="availability-panel"
      aria-label={t.title}
      ref={heading}
      tabIndex={-1}
    >
      <p className="hint">
        {t.zone}: <bdi>{clinic.timezone}</bdi>
      </p>
      <div aria-busy={loading}>
        {loading && !slots.length && <p role="status">{t.loading}</p>}
        {failed && (
          <div>
            <p role="alert">{t.error}</p>
            <button
              className="secondary"
              type="button"
              disabled={loading}
              onClick={() => (next ? void more() : setAttempt((n) => n + 1))}
            >
              {t.retry}
            </button>
          </div>
        )}
        {!loading && !failed && !slots.length && <p>{t.empty}</p>}
        <SlotList
          slots={slots}
          language={language}
          timeZone={clinic.timezone}
          action={(slot) =>
            canCreate &&
            slot.status === "open" &&
            (clinic.isOwner || slot.practitionerId === accountId) ? (
              <button
                type="button"
                className="text-button"
                disabled={busy || confirm !== null}
                onClick={(event) => {
                  restore.current = event.currentTarget;
                  setConfirm(slot);
                  setFeedback(null);
                }}
              >
                {t.withdraw}
              </button>
            ) : null
          }
        />
        {next && !failed && (
          <button
            type="button"
            className="secondary"
            disabled={loading}
            onClick={() => void more()}
          >
            {t.more}
          </button>
        )}
        <button
          type="button"
          className="text-button"
          disabled={loading || busy || confirm !== null}
          onClick={() => setAttempt((n) => n + 1)}
        >
          {t.refresh}
        </button>
      </div>
      {confirm && (
        <div className="slot-confirm" role="group" aria-label={t.withdraw}>
          <p>{t.confirm}</p>
          <button
            type="button"
            ref={keep}
            className="secondary"
            disabled={busy}
            onClick={() => setConfirm(null)}
          >
            {t.keep}
          </button>
          <button type="button" disabled={busy} onClick={() => void withdraw()}>
            {busy ? t.saving : t.withdraw}
          </button>
        </div>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {canCreate && (
        <details>
          <summary>{t.create}</summary>
          {clinic.isOwner && teamFailed && <p role="alert">{t.teamError}</p>}
          {clinic.isOwner && (teamNext !== null || teamFailed) && (
            <button
              type="button"
              className="secondary"
              disabled={teamBusy}
              onClick={() => void moreTeam()}
            >
              {teamFailed ? t.retry : t.teamMore}
            </button>
          )}
          <SlotForm
            key={clinic.clinicId}
            language={language}
            timeZone={clinic.timezone}
            accountId={accountId}
            owner={clinic.isOwner}
            members={members}
            busy={busy}
            disabled={confirm !== null}
            save={save}
          />
        </details>
      )}
    </section>
  );
}
