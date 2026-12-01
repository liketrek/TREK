export function sameMailbox(stored: string, claimed: string): boolean {
  const storedAt = stored.lastIndexOf('@');
  const claimedAt = claimed.lastIndexOf('@');
  if (storedAt < 1 || claimedAt < 1 || storedAt === stored.length - 1 || claimedAt === claimed.length - 1) return false;

  return (
    stored.slice(0, storedAt) === claimed.slice(0, claimedAt) &&
    stored.slice(storedAt + 1).toLowerCase() === claimed.slice(claimedAt + 1).toLowerCase()
  );
}
