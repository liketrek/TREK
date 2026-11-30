import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import JourneyEntryComments, { GuestEntryComments, MemberEntryComments } from './JourneyEntryComments';

vi.mock('../../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key, locale: 'en' }) }));

afterEach(() => localStorage.removeItem('trek.journey.guestName'));

const entry = {
  id: 17,
  author_name: 'Robin',
  is_guest: false,
  body: 'A quiet spot by the river',
  created_at: '2026-05-14T09:00:00Z',
};

describe('Journey entry comments', () => {
  it('opens and closes a thread and omits the control for an empty read-only thread', () => {
    const onAdd = vi.fn();
    const { rerender } = render(<JourneyEntryComments comments={[entry]} canWrite={false} onAdd={onAdd} />);
    const control = () => screen.getByRole('button', { name: 'journey.comments.count' });
    expect(control()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(control());
    expect(control()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(entry.body)).toBeVisible();
    fireEvent.click(control());
    expect(screen.queryByText(entry.body)).toBeNull();
    rerender(<JourneyEntryComments comments={[]} canWrite={false} onAdd={onAdd} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('takes a guest name, shows a refusal, and remembers the name after a successful retry', async () => {
    const addComment = vi.fn().mockResolvedValueOnce('rate_limited').mockResolvedValueOnce('ok');
    render(<GuestEntryComments entryId={13} thread={{ commentsOpen: true, byEntry: new Map(), addComment }} />);
    fireEvent.click(screen.getByRole('button', { name: 'journey.comments.write' }));
    const text = screen.getByRole('textbox', { name: 'journey.comments.write' });
    const name = screen.getByRole('textbox', { name: 'common.name' });
    const send = screen.getByRole('button', { name: 'journey.comments.send' });
    fireEvent.change(text, { target: { value: ' Walked here too ' } });
    expect(send).toBeDisabled();
    fireEvent.change(name, { target: { value: ' Lee ' } });
    fireEvent.click(send);
    expect(await screen.findByText('common.tooManyAttempts')).toBeVisible();
    expect(text).toHaveValue(' Walked here too ');
    expect(localStorage.getItem('trek.journey.guestName')).toBeNull();
    fireEvent.click(send);
    await waitFor(() => expect(text).toHaveValue(''));
    expect(addComment).toHaveBeenLastCalledWith(13, 'Lee', 'Walked here too');
    expect(localStorage.getItem('trek.journey.guestName')).toBe('Lee');
  });

  it('lets the moderator show and delete a hidden comment and keeps the public-sharing hint visible', () => {
    const setHidden = vi.fn().mockResolvedValue(true);
    const remove = vi.fn().mockResolvedValue(true);
    const thread = {
      byEntry: new Map([[13, [{ ...entry, hidden: true }]]]),
      canModerate: true,
      add: vi.fn().mockResolvedValue(true),
      setHidden,
      remove,
    };
    render(<MemberEntryComments entryId={13} thread={thread} defaultOpen />);
    expect(screen.getByText('journey.comments.hidden')).toBeVisible();
    expect(screen.getByText('journey.comments.publicHint')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'journey.comments.show' }));
    fireEvent.click(screen.getByRole('button', { name: 'common.delete' }));
    expect(setHidden).toHaveBeenCalledWith(entry.id, false);
    expect(remove).toHaveBeenCalledWith(entry.id);
  });
});
