import { Migration } from '@mikro-orm/migrations';

interface AuditRow {
  action: string;
  user_id: number | string | null;
  resource: string | null;
  details: string | null;
}

interface UserEmailRow {
  id: number | string;
  email: string;
  first_seen_version: string | null;
}

interface AuditDetails {
  email?: unknown;
  role?: unknown;
  method?: unknown;
  targetUser?: unknown;
  fields?: unknown;
}

/** One admin save of an account: the address it found, and whether it sent an email at all. */
interface AdminSave {
  found: string | null;
  sentEmail: boolean;
}

interface History {
  /** The address a public signup registered the account with; null for any other creation. */
  signup: string | null;
  /** The admin saves since its creation, oldest first. */
  saves: AdminSave[];
}

function readDetails(details: string | null): AuditDetails {
  if (!details) return {};
  try {
    const value: unknown = JSON.parse(details);
    return value && typeof value === 'object' ? (value as AuditDetails) : {};
  } catch {
    return {};
  }
}

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * The address of a public signup, or null. The setup account registers locally
 * too but as the admin, and an SSO signup names its method; neither is an
 * address somebody typed into the signup form.
 */
function signupAddress(details: AuditDetails): string | null {
  if (details.role !== 'user' || details.method !== undefined || typeof details.email !== 'string') return null;
  return normalize(details.email);
}

/** The major version an account was first seen on; NaN for an account older than the column. */
function firstSeenMajor(version: string | null): number {
  return Number.parseInt((version ?? '').replace(/^v/i, ''), 10);
}

/**
 * Marks the address an account still holds from its public signup as one it
 * typed in itself.
 *
 * Since 5.0.0 a signup sets `email_self_asserted` at once. The earlier backfills
 * (`Migration20200101042800_an_email_the_account_typed_in_itself`,
 * `Migration20200101046480_an_address_changed_after_an_admin_made_the_account`,
 * `Migration20200101046500_an_address_moved_before_an_admin_saved_the_account`)
 * only marked accounts whose address moved away from the one they were created
 * with, so an account that signed up before 5.0.0 and kept its signup address
 * stayed at 0. That address proves no more about who owns the mailbox than a
 * changed one, and an SSO sign-in asserting it linked into the account.
 *
 * The history is read like `Migration20200101046500`: a creation row starts the
 * account's history anew, so only the latest one counts, and only a
 * `user.register` row of a public signup gives the account a signup address. An
 * admin's creation, the setup account, an SSO signup and an unreadable row leave
 * it as it is. An account whose last admin save that found another address sent
 * an email (or whose found address is unreadable) may hold an address the admin
 * typed in, such as the documented confirmation of changing the address away and
 * back, so it stays as it is too. So does an account first seen on 5.0.0 or later:
 * its signup set the flag, and a 0 there is an admin's decision.
 *
 * Only accounts still at 0 are touched, and nothing is ever cleared. An account
 * with no creation row (made before the audit log existed, or whose rows were
 * pruned) stays as it is: nothing tells where its address came from.
 */
export class Migration20200101046680_a_signup_address_is_one_the_account_typed_in extends Migration {
  override name = 'Migration20200101046680_a_signup_address_is_one_the_account_typed_in';

  override async up(): Promise<void> {
    const rows = (await this.execute(
      `SELECT action, user_id, resource, details FROM audit_log
        WHERE action IN ('user.register', 'admin.user_create', 'admin.user_update')
        ORDER BY id`,
    )) as AuditRow[];

    const histories = new Map<string, History>();
    for (const row of rows) {
      const details = readDetails(row.details);
      if (row.action === 'admin.user_update') {
        const history = row.resource ? histories.get(row.resource) : undefined;
        if (!history) continue;
        const found = typeof details.targetUser === 'string' ? normalize(details.targetUser) : null;
        const sentEmail = !Array.isArray(details.fields) || details.fields.includes('email');
        history.saves.push({ found, sentEmail });
        continue;
      }
      // A registration names the account in user_id, an admin's creation in resource.
      const owner = row.action === 'user.register' ? row.user_id : row.resource;
      if (owner === null) continue;
      const signup = row.action === 'user.register' ? signupAddress(details) : null;
      histories.set(String(owner), { signup, saves: [] });
    }
    if (histories.size === 0) return;

    const users = (await this.execute(
      `SELECT id, email, first_seen_version FROM users WHERE COALESCE(is_guest, 0) = 0 AND email_self_asserted = 0`,
    )) as UserEmailRow[];
    // Queued, run after up() returns; the id comes from the database and is
    // checked to be an integer, nothing a user typed.
    for (const user of users) {
      const history = histories.get(String(user.id));
      if (!history?.signup) continue;
      if (firstSeenMajor(user.first_seen_version) >= 5) continue;
      const current = normalize(user.email);
      if (history.signup !== current) continue;
      const lastOther = [...history.saves].reverse().find((save) => save.found !== current);
      if (lastOther && (lastOther.found === null || lastOther.sentEmail)) continue;
      const rowId = Number(user.id);
      if (!Number.isInteger(rowId)) continue;
      this.addSql(`UPDATE users SET email_self_asserted = 1 WHERE id = ${rowId}`);
    }
  }
}
