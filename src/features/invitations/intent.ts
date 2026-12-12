export type InvitationIntent = { token: string } | { invalid: true } | null;
/** Call once before Firebase or React starts. Never persist the private token. */
export function consumeInvitation(
  location: Pick<Location, "hash" | "pathname" | "search">,
  history: Pick<History, "replaceState">,
): InvitationIntent {
  if (!location.hash.startsWith("#invite")) return null;
  const match = /^#invite=([A-Za-z0-9_-]{43})$/.exec(location.hash);
  history.replaceState(null, "", location.pathname + location.search);
  return match ? { token: match[1] } : { invalid: true };
}
