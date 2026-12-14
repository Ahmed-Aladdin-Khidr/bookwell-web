import { useUsageScreen } from "../../core/analytics/use-screen";
import { useEffect, useRef, useState } from "react";
import type {
  InvitationCreate,
  StaffPage,
  InvitationsPage,
} from "@aladdin/bookwell-contract/client";
import type { Language } from "../../core/i18n/messages";
import type { StaffGateway } from "./gateway";
import { staffCopy } from "./messages";
export function TeamPanel({
  clinicId,
  language,
  client,
}: {
  clinicId: number;
  language: Language;
  client: StaffGateway;
}) {
  useUsageScreen("staff_team");
  const t = staffCopy[language];
  const [members, setMembers] = useState<StaffPage | null>(null),
    [invitations, setInvitations] = useState<InvitationsPage | null>(null),
    [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [email, setEmail] = useState(""),
    [role, setRole] = useState<"practitioner" | "receptionist">("practitioner"),
    [link, setLink] = useState(""),
    [copied, setCopied] = useState<"copied" | "copyError" | null>(null),
    [confirmation, setConfirmation] = useState<
      { kind: "remove"; id: number } | { kind: "revoke"; id: string } | null
    >(null),
    [updated, setUpdated] = useState(false);
  const request = useRef<AbortController | null>(null),
    locked = useRef(false),
    pending = useRef<InvitationCreate | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setMembers(null);
    setInvitations(null);
    setError(false);
    setLink("");
    setConfirmation(null);
    setUpdated(false);
    locked.current = true;
    setBusy(true);
    void Promise.all([
      client.members(clinicId, undefined, controller.signal),
      client.invitations(clinicId, undefined, controller.signal),
    ])
      .then(([m, i]) => {
        if (!controller.signal.aborted) {
          setMembers(m);
          setInvitations(i);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          locked.current = false;
          setBusy(false);
        }
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [client, clinicId, attempt]);
  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(false);
    setUpdated(false);
    const controller = new AbortController();
    request.current = controller;
    try {
      await action(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  const id = `team-${clinicId}`;
  return (
    <section className="team-panel" aria-label={t.title} aria-busy={busy}>
      <h4>{t.title}</h4>
      {error && <p role="alert">{t.error}</p>}
      {!members || !invitations ? (
        error ? (
          <button type="button" onClick={() => setAttempt((x) => x + 1)}>
            {t.retry}
          </button>
        ) : (
          <p role="status">{t.loading}</p>
        )
      ) : (
        <>
          <h5>{t.members}</h5>
          <ul className="team-list">
            {members.members.map((m) => (
              <li key={m.accountId}>
                <strong>{m.name}</strong>
                <bdi>{m.email}</bdi>
                <span>
                  {m.isOwner
                    ? t.owner
                    : m.role === "receptionist"
                      ? t.receptionist
                      : t.practitioner}
                </span>
                {!m.isOwner && (
                  <button
                    type="button"
                    className="secondary"
                    aria-label={`${t.remove} ${m.name}`}
                    disabled={busy}
                    onClick={() =>
                      setConfirmation({ kind: "remove", id: m.accountId })
                    }
                  >
                    {t.remove}
                    <span className="sr-only"> {m.name}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
          {members.nextAfter != null && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async (signal) => {
                  const page = await client.members(
                    clinicId,
                    members.nextAfter!,
                    signal,
                  );
                  if (!signal.aborted)
                    setMembers({
                      members: [...members.members, ...page.members],
                      nextAfter: page.nextAfter,
                    });
                })
              }
            >
              {t.more}
              <span className="sr-only"> {t.members}</span>
            </button>
          )}
          <form
            aria-label={t.invite}
            onSubmit={(e) => {
              e.preventDefault();
              void run(async (signal) => {
                const normalized = email.trim().toLowerCase();
                if (
                  !pending.current ||
                  pending.current.email !== normalized ||
                  pending.current.role !== role
                )
                  pending.current = {
                    email: normalized,
                    role,
                    requestId: crypto.randomUUID(),
                  };
                const result = await client.invite(
                  clinicId,
                  pending.current,
                  signal,
                );
                if (signal.aborted) return;
                const url = new URL(
                  language === "ar" ? "/ar/app/" : "/app/",
                  "https://app.bookwell.aladdinpop.com",
                );
                url.hash = `invite=${result.token}`;
                setLink(url.href);
                setCopied(null);
                setInvitations((current) =>
                  current
                    ? {
                        ...current,
                        invitations: [
                          result.invitation,
                          ...current.invitations.filter(
                            (i) => i.id !== result.invitation.id,
                          ),
                        ],
                      }
                    : current,
                );
                pending.current = null;
                setEmail("");
              });
            }}
          >
            <label htmlFor={`${id}-email`}>{t.email}</label>
            <input
              id={`${id}-email`}
              type="email"
              autoComplete="off"
              required
              maxLength={254}
              value={email}
              disabled={busy}
              onChange={(e) => {
                setEmail(e.target.value);
                setLink("");
              }}
            />
            <label htmlFor={`${id}-role`}>{t.role}</label>
            <select
              id={`${id}-role`}
              value={role}
              disabled={busy}
              onChange={(e) => {
                setRole(
                  e.target.value === "receptionist"
                    ? "receptionist"
                    : "practitioner",
                );
                setLink("");
              }}
            >
              <option value="practitioner">{t.practitioner}</option>
              <option value="receptionist">{t.receptionist}</option>
            </select>
            <button disabled={busy} type="submit">
              {busy ? t.busy : t.invite}
            </button>
          </form>
          {link && (
            <div className="private-link">
              <label htmlFor={`${id}-link`}>{t.share}</label>
              <input
                id={`${id}-link`}
                value={link}
                readOnly
                dir="ltr"
                onFocus={(e) => e.target.select()}
              />
              <p>{t.shareHelp}</p>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  void Promise.resolve()
                    .then(() => navigator.clipboard.writeText(link))
                    .then(() => setCopied("copied"))
                    .catch(() => setCopied("copyError"));
                }}
              >
                {t.copy}
              </button>
              {copied && <p role="status">{t[copied]}</p>}
            </div>
          )}
          <h5>{t.invitations}</h5>
          {!invitations.invitations.length && <p>{t.empty}</p>}
          <ul className="team-list">
            {invitations.invitations.map((i) => (
              <li key={i.id}>
                <bdi>{i.email}</bdi>
                <span>{t[i.role]}</span>
                <span>{t[i.status]}</span>
                <span>
                  {t.expires}:{" "}
                  <bdi>
                    {new Intl.DateTimeFormat(language, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(i.expiresAt)}
                  </bdi>
                </span>
                {i.status === "pending" && (
                  <button
                    aria-label={`${t.revoke} ${i.email}`}
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      setConfirmation({ kind: "revoke", id: i.id })
                    }
                  >
                    {t.revoke}
                    <span className="sr-only"> {i.email}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
          {invitations.nextAfter != null && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async (signal) => {
                  const page = await client.invitations(
                    clinicId,
                    invitations.nextAfter!,
                    signal,
                  );
                  if (!signal.aborted)
                    setInvitations({
                      invitations: [
                        ...invitations.invitations,
                        ...page.invitations,
                      ],
                      nextAfter: page.nextAfter,
                    });
                })
              }
            >
              {t.more}
              <span className="sr-only"> {t.invitations}</span>
            </button>
          )}
          {confirmation && (
            <div
              className="team-confirm"
              role="group"
              aria-label={confirmation.kind === "remove" ? t.remove : t.revoke}
            >
              <p>
                <bdi>
                  {confirmation.kind === "remove"
                    ? members.members.find(
                        (m) => m.accountId === confirmation.id,
                      )?.email
                    : invitations.invitations.find(
                        (i) => i.id === confirmation.id,
                      )?.email}
                </bdi>
              </p>
              <p>
                {confirmation.kind === "remove" ? t.warning : t.revokeWarning}
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async (signal) => {
                    if (confirmation.kind === "remove")
                      await client.remove(clinicId, confirmation.id, signal);
                    else await client.revoke(clinicId, confirmation.id, signal);
                    if (signal.aborted) return;
                    setLink("");
                    const [m, i] = await Promise.all([
                      client.members(clinicId, undefined, signal),
                      client.invitations(clinicId, undefined, signal),
                    ]);
                    if (!signal.aborted) {
                      setMembers(m);
                      setInvitations(i);
                      setConfirmation(null);
                      setUpdated(true);
                    }
                  })
                }
              >
                {t.confirm}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setConfirmation(null)}
              >
                {t.cancel}
              </button>
            </div>
          )}
          {updated && <p role="status">{t.updated}</p>}
        </>
      )}
    </section>
  );
}
