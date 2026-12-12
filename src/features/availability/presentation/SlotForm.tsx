import { useId, useMemo, useRef, useState } from "react";
import type {
  SlotCreate,
  StaffMember,
} from "@aladdin/bookwell-contract/client";
import validateSlot from "@aladdin/bookwell-contract/validators/slot-create";
import type { Language } from "../../../core/i18n/messages";
import { safeOutcome, startUsageAction } from "../../../core/analytics/actions";
import { resolveClinicTime } from "../data/clinic-time";
import { availabilityCopy } from "./messages";
export function SlotForm({
  language,
  timeZone,
  accountId,
  owner,
  members,
  busy,
  disabled = false,
  save,
}: {
  language: Language;
  timeZone: string;
  accountId: number;
  owner: boolean;
  members: StaffMember[];
  busy: boolean;
  disabled?: boolean;
  save: (input: SlotCreate) => Promise<unknown>;
}) {
  const t = availabilityCopy[language],
    id = useId();
  const [practitionerId, setPractitioner] = useState(accountId),
    [publicName, setName] = useState(""),
    [publicNameAr, setNameAr] = useState(""),
    [local, setLocal] = useState(""),
    [duration, setDuration] = useState(30),
    [kind, setKind] = useState<SlotCreate["kind"]>("clinic"),
    [consent, setConsent] = useState(false),
    [occurrence, setOccurrence] = useState(""),
    [error, setError] = useState<string | null>(null);
  const pending = useRef<{ key: string; input: SlotCreate } | null>(null),
    lock = useRef(false);
  const resolved = useMemo(
    () => resolveClinicTime(local, timeZone),
    [local, timeZone],
  );
  const doctors = members.filter(
    (member) => member.role === "practitioner" || member.role === "dentist",
  );
  const change = () => {
    setConsent(false);
    setError(null);
  };
  return (
    <form
      className="slot-form"
      aria-label={t.create}
      aria-busy={busy}
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        if (lock.current || busy || disabled) return;
        const finish = startUsageAction("clinic_availability", "create_slot");
        setError(null);
        const startsAt =
          resolved.kind === "unique"
            ? resolved.startsAt
            : resolved.kind === "ambiguous"
              ? occurrence === "earlier"
                ? resolved.earlier
                : occurrence === "later"
                  ? resolved.later
                  : null
              : null;
        if (
          !event.currentTarget.checkValidity() ||
          !consent ||
          startsAt == null ||
          startsAt < Date.now() ||
          startsAt > Date.now() + 90 * 86400000
        ) {
          finish("validation");
          setError(
            startsAt == null
              ? resolved.kind === "ambiguous"
                ? t.repeated
                : t.invalidTime
              : t.validation,
          );
          event.currentTarget.reportValidity();
          return;
        }
        const input = {
          practitionerId,
          publicName: publicName.trim(),
          publicNameAr: publicNameAr.trim(),
          startsAt,
          durationMinutes: duration,
          kind,
          confirmPublic: true as const,
        };
        const key = JSON.stringify(input);
        if (pending.current?.key !== key)
          pending.current = {
            key,
            input: { ...input, requestId: crypto.randomUUID() },
          };
        if (!validateSlot(pending.current.input)) {
          finish("validation");
          setError(t.validation);
          return;
        }
        lock.current = true;
        try {
          await save(pending.current.input);
          finish("success");
          pending.current = null;
          setLocal("");
          setConsent(false);
          setOccurrence("");
        } catch (error) {
          const outcome = safeOutcome(error);
          finish(outcome);
          if (outcome !== "cancelled")
            setError(outcome === "conflict" ? t.conflict : t.failed);
        } finally {
          lock.current = false;
        }
      }}
    >
      <fieldset disabled={busy || disabled}>
        {owner && (
          <>
            <label htmlFor={id + "-clinician"}>{t.clinician}</label>
            <select
              id={id + "-clinician"}
              value={practitionerId}
              onChange={(event) => {
                setPractitioner(Number(event.target.value));
                change();
              }}
            >
              {!doctors.some((member) => member.accountId === accountId) && (
                <option value={accountId}>{t.self}</option>
              )}
              {doctors.map((member) => (
                <option key={member.accountId} value={member.accountId}>
                  {member.name || member.email}
                </option>
              ))}
            </select>
          </>
        )}
        <label htmlFor={id + "-name"}>{t.name}</label>
        <input
          id={id + "-name"}
          value={publicName}
          onChange={(event) => {
            setName(event.target.value);
            change();
          }}
          required
          minLength={2}
          maxLength={100}
          autoComplete="off"
        />
        <label htmlFor={id + "-arabic"}>{t.nameAr}</label>
        <input
          id={id + "-arabic"}
          value={publicNameAr}
          onChange={(event) => {
            setNameAr(event.target.value);
            change();
          }}
          maxLength={100}
          dir="auto"
          autoComplete="off"
        />
        <label htmlFor={id + "-time"}>{t.start}</label>
        <input
          id={id + "-time"}
          type="datetime-local"
          value={local}
          onChange={(event) => {
            setLocal(event.target.value);
            setOccurrence("");
            change();
          }}
          aria-describedby={id + "-zone"}
          required
        />
        <p className="hint" id={id + "-zone"}>
          {t.zone}: <bdi>{timeZone}</bdi>
        </p>
        {resolved.kind === "ambiguous" && (
          <>
            <label htmlFor={id + "-occurrence"}>{t.repeated}</label>
            <select
              id={id + "-occurrence"}
              value={occurrence}
              onChange={(event) => {
                setOccurrence(event.target.value);
                change();
              }}
              required
            >
              <option value="">{t.choose}</option>
              <option value="earlier">
                {t.first} (UTC{resolved.earlierOffset})
              </option>
              <option value="later">
                {t.second} (UTC{resolved.laterOffset})
              </option>
            </select>
          </>
        )}
        <div className="slot-form-grid">
          <div>
            <label htmlFor={id + "-duration"}>{t.duration}</label>
            <input
              id={id + "-duration"}
              type="number"
              min={5}
              max={180}
              step={5}
              value={duration}
              onChange={(event) => {
                setDuration(Number(event.target.value));
                change();
              }}
              required
            />
          </div>
          <div>
            <label htmlFor={id + "-kind"}>{t.kind}</label>
            <select
              id={id + "-kind"}
              value={kind}
              onChange={(event) => {
                setKind(event.target.value === "video" ? "video" : "clinic");
                change();
              }}
            >
              <option value="clinic">{t.clinic}</option>
              <option value="video">{t.video}</option>
            </select>
          </div>
        </div>
        <label className="slot-consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            required
          />
          {t.consent}
        </label>
        <button type="submit">{busy ? t.saving : t.save}</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
