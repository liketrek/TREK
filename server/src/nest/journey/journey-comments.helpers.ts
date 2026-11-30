import type { JourneyCommentRow } from '../../db/repositories/JourneyEntryComments.repository';
import { utcSuffix } from '../../db/types';
import { avatarUrl } from '../common/avatarUrl';
import type { JourneyComment, JourneyPublicComment } from '@trek/shared';

/**
 * The pure half of the journey comments (#1702): how a stored comment reads
 * for the journey's people and for a reader of the share link, and whether an
 * entry is one a reader of the link can see.
 */

/** A comment as the journey's people see it; `viewerId` decides whether it is theirs to delete. */
export function toJourneyComment(row: JourneyCommentRow, viewerId: number): JourneyComment {
  return {
    id: row.id,
    entry_id: row.entry_id,
    user_id: row.user_id,
    author_name: row.user_id !== null ? row.username : row.guest_name,
    avatar_url: row.user_id !== null ? avatarUrl({ avatar: row.avatar }) : null,
    is_guest: row.user_id === null && row.guest_name !== null,
    body: row.body,
    hidden: row.hidden === 1,
    created_at: utcSuffix(row.created_at),
    own: row.user_id !== null && row.user_id === viewerId,
  };
}

/** A comment on the public page: the name it is signed with and its text, never an account id or a picture. */
export function toPublicComment(row: JourneyCommentRow): JourneyPublicComment {
  return {
    id: row.id,
    entry_id: row.entry_id,
    author_name: row.user_id !== null ? row.username : row.guest_name,
    is_guest: row.user_id === null && row.guest_name !== null,
    body: row.body,
    created_at: utcSuffix(row.created_at),
  };
}

/** Whether a reader of the share link sees the entry: published, not a skeleton, not a dismissed suggestion. */
export function isPublicEntry(entry: { type: string; is_draft?: number | null; dismissed?: number | null }): boolean {
  return entry.type !== 'skeleton' && !entry.is_draft && !entry.dismissed;
}

/** How a notification names an entry: its title, else its date. */
export function entryLabel(entry: { title?: string | null; entry_date: string }): string {
  return entry.title?.trim() || entry.entry_date;
}
