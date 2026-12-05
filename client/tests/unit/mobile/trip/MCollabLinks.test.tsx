import type { CollabLink } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addListener } from '../../../../src/api/websocket';
import MCollabLinks from '../../../../src/mobile/screens/trip/tabs/MCollabLinks';
import { collabLinkRepo } from '../../../../src/repo/collabLinkRepo';
import { buildPlanner } from '../../../helpers/mobileTrip';
import { act, fireEvent, render, screen, waitFor, within } from '../../../helpers/render';

const sample: CollabLink = {
  id: 7,
  trip_id: 1,
  user_id: 1,
  title: 'Train tickets',
  url: 'https://example.com/tickets',
  pinned: 0,
  created_at: null,
  updated_at: null,
  username: 'Alice',
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(addListener).mockClear();
  vi.spyOn(collabLinkRepo, 'list').mockResolvedValue({ links: [] });
});

describe('MCollabLinks', () => {
  it('lets a viewer open a link, with the title and host visible', async () => {
    vi.mocked(collabLinkRepo.list).mockResolvedValue({ links: [sample] });
    render(<MCollabLinks planner={buildPlanner({ can: () => false })} />);

    const link = await screen.findByRole('link', { name: /Train tickets/ });
    expect(link).toHaveAttribute('href', sample.url);
    expect(link).toHaveTextContent('example.com');
    expect(screen.queryByRole('button', { name: 'collab.links.add' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /files.menu/ })).not.toBeInTheDocument();
  });

  it('saves an entered title and address and lists the saved link once', async () => {
    let finish = () => {};
    const create = vi.spyOn(collabLinkRepo, 'create').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ link: sample });
        })
    );
    render(<MCollabLinks planner={buildPlanner()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'collab.links.add' }));
    const form = screen.getByRole('dialog', { name: 'collab.links.add' });
    fireEvent.change(within(form).getByLabelText('collab.links.titlePlaceholder'), { target: { value: sample.title } });
    fireEvent.change(within(form).getByLabelText('reservations.urlLabel'), {
      target: { value: 'example.com/tickets' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'collab.links.save' }));
    expect(create).toHaveBeenCalledWith(1, { title: sample.title, url: sample.url });

    const message = { type: 'collab:link:created', tripId: 1, link: sample };
    act(() => vi.mocked(addListener).mock.calls.forEach(([listener]) => listener(message)));
    await act(async () => finish());
    expect(await screen.findAllByRole('link', { name: /Train tickets/ })).toHaveLength(1);
  });

  it('keeps unsaved input when the server refuses an edit', async () => {
    vi.mocked(collabLinkRepo.list).mockResolvedValue({ links: [sample] });
    vi.spyOn(collabLinkRepo, 'update').mockRejectedValueOnce(new Error('offline'));
    render(<MCollabLinks planner={buildPlanner()} />);
    fireEvent.click(await screen.findByRole('button', { name: /files.menu/ }));
    fireEvent.click(screen.getByRole('button', { name: 'collab.links.edit' }));
    const form = screen.getByRole('dialog', { name: 'collab.links.edit' });
    fireEvent.change(within(form).getByLabelText('collab.links.titlePlaceholder'), { target: { value: 'New title' } });
    fireEvent.click(within(form).getByRole('button', { name: 'collab.links.save' }));

    await waitFor(() => expect(within(form).getByRole('button', { name: 'collab.links.save' })).toBeEnabled());
    expect(within(form).getByDisplayValue('New title')).toBeInTheDocument();
  });

  it('offers to retry instead of showing the empty list when loading fails', async () => {
    vi.mocked(collabLinkRepo.list).mockRejectedValueOnce(new Error('offline'));
    render(<MCollabLinks planner={buildPlanner()} />);
    const retry = await screen.findByRole('button', { name: 'common.errorRetry' });
    expect(screen.queryByText('collab.links.empty')).not.toBeInTheDocument();
    fireEvent.click(retry);
    expect(await screen.findByText('collab.links.empty')).toBeInTheDocument();
  });
});
