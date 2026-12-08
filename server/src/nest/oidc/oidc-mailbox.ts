export function sameMailbox(stored: string, claimed: string, ignoreLocalCase = false): boolean {
  const storedAt = stored.lastIndexOf('@');
  const claimedAt = claimed.lastIndexOf('@');
  if (storedAt < 1 || claimedAt < 1 || storedAt === stored.length - 1 || claimedAt === claimed.length - 1) return false;

  const storedLocal = stored.slice(0, storedAt);
  const claimedLocal = claimed.slice(0, claimedAt);
  return (
    (ignoreLocalCase ? storedLocal.toLowerCase() === claimedLocal.toLowerCase() : storedLocal === claimedLocal) &&
    stored.slice(storedAt + 1).toLowerCase() === claimed.slice(claimedAt + 1).toLowerCase()
  );
}
