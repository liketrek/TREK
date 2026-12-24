// FE-COSTS-SOLO-001 to FE-COSTS-SOLO-010: a trip of one has nothing to split (#2689), only paid and still to pay (#3474)
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildBudgetItem, buildTrip, buildUser } from '../../../tests/helpers/factories';
import { server } from '../../../tests/helpers/msw/server';
import { render, screen, waitFor, within } from '../../../tests/helpers/render';
import { resetAllStores, seedStore } from '../../../tests/helpers/store';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTripStore } from '../../store/tripStore';
import type { BudgetItem } from '../../types';
import CostsPanel from './CostsPanel';

const alice = { id: 1, username: 'alice', avatar_url: null };

type Flow = { from: { user_id: number; username: string }; to: { user_id: number; username: string }; amount: number };

const museum = (over: Partial<BudgetItem> = {}): BudgetItem =>
  ({
    ...buildBudgetItem({ trip_id: 1 }),
    id: 701,
    name: 'Museum',
    category: 'activities',
    total_price: 40,
    expense_date: '2025-06-15',
    payers: [{ user_id: 1, amount: 40 }],
    members: [{ user_id: 1, username: 'alice' }],
    ...over,
  }) as unknown as BudgetItem;

function mount(items: BudgetItem[], flows: Flow[] = []) {
  server.use(
    http.get('/api/trips/1/budget', () => HttpResponse.json({ items })),
    http.get('/api/trips/1/budget/settlement', () => HttpResponse.json({ balances: [], flows, settlements: [] }))
  );
  return render(<CostsPanel tripId={1} tripMembers={[alice]} />);
}

beforeEach(() => {
  resetAllStores();
  seedStore(useTripStore, { trip: buildTrip({ id: 1, currency: 'EUR' }) });
  seedStore(useAuthStore, { user: buildUser({ id: 1, username: 'alice' }), isAuthenticated: true });
  seedStore(useSettingsStore, { settings: { ...useSettingsStore.getState().settings, default_currency: 'EUR' } });
});

describe('CostsPanel on a trip of one (#2689)', () => {
  it('FE-COSTS-SOLO-001: the total stands alone, without owing, settling or balances', async () => {
    mount([museum()]);
    await screen.findByText('Museum');
    expect(screen.getByRole('region', { name: 'Total trip spend' })).toHaveTextContent('1 expense');
    for (const name of ['You owe', "You're owed", 'Outstanding amount', 'Settle up', 'Balances', 'Final budget']) {
      expect(screen.queryByRole('region', { name })).toBeNull();
    }
    expect(screen.getByRole('region', { name: 'By category' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Settle up' })).toBeNull();
    expect(screen.queryByText('Split')).toBeNull();
  });

  it('FE-COSTS-SOLO-002: an expense nobody paid is not flagged unfinished, and the editor asks for no payer or split', async () => {
    const user = userEvent.setup();
    mount([museum({ payers: [] })]);
    await screen.findByText('Museum');
    expect(screen.queryByText('Unfinished')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Who paid?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Equally' })).toBeNull();
  });

  it('FE-COSTS-SOLO-003: money still open with someone who left keeps the splitting side', async () => {
    const shared = museum({
      members: [
        { user_id: 1, username: 'alice' },
        { user_id: 9, username: 'zoe' },
      ],
    } as never);
    mount([shared], [{ from: { user_id: 9, username: 'zoe' }, to: { user_id: 1, username: 'alice' }, amount: 20 }]);
    expect(await screen.findByRole('region', { name: 'Settle up' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'You owe' })).toBeInTheDocument();
  });

  it('FE-COSTS-SOLO-004: what is still to pay is marked and added up, and gone once everything is paid (#3474)', async () => {
    const { unmount } = mount([museum({ payers: [] }), museum({ id: 702, name: 'Train', total_price: 15 })]);
    await screen.findByText('Museum');
    const open = screen.getByRole('region', { name: 'Still to pay' });
    expect(open).toHaveTextContent('40');
    expect(open).toHaveTextContent('1 expense');
    expect(screen.getAllByRole('img', { name: 'Still to pay' })).toHaveLength(1);
    unmount();

    mount([museum()]);
    await screen.findByText('Museum');
    expect(screen.queryByRole('region', { name: 'Still to pay' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Still to pay' })).toBeNull();
  });

  it('FE-COSTS-SOLO-005: the editor marks an open expense as paid, which records you as its payer (#3474)', async () => {
    const user = userEvent.setup();
    const bodies: Record<string, unknown>[] = [];
    mount([museum({ payers: [] })]);
    server.use(
      http.put('/api/trips/1/budget/701', async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ item: museum() });
      })
    );
    await screen.findByText('Museum');
    await user.click(screen.getByRole('button', { name: 'Edit: Museum' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Still to pay' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Paid' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ payers: [{ user_id: 1, amount: 40 }], total_price: 40 });
  });

  it('FE-COSTS-SOLO-006: the table sums up paid against open, without asking by payer (#3474)', async () => {
    const user = userEvent.setup();
    localStorage.setItem('trek:costs-view', 'table');
    try {
      mount([museum({ payers: [] }), museum({ id: 702, name: 'Train', total_price: 15 })]);
      const summary = await screen.findByRole('region', { name: 'Summary' });
      expect(within(summary).queryByRole('button', { name: 'Payer' })).toBeNull();
      await user.click(within(summary).getByRole('button', { name: 'Status' }));
      expect(within(summary).getByText('Open')).toBeInTheDocument();
      expect(within(summary).getByText('Paid')).toBeInTheDocument();
    } finally {
      localStorage.removeItem('trek:costs-view');
    }
  });

  describe('typing a total in the table', () => {
    beforeEach(() => localStorage.setItem('trek:costs-view', 'table'));
    afterEach(() => localStorage.removeItem('trek:costs-view'));

    /** Types `total` into the row's cell and gives back what was sent. */
    async function typeTotal(item: BudgetItem, shown: string, total: string) {
      const user = userEvent.setup();
      const bodies: Record<string, unknown>[] = [];
      mount([item]);
      server.use(
        http.put('/api/trips/1/budget/701', async ({ request }) => {
          const body = (await request.json()) as Partial<BudgetItem>;
          bodies.push(body);
          return HttpResponse.json({ item: { ...item, ...body } });
        })
      );
      await user.click(await screen.findByRole('button', { name: new RegExp(`^Total: ${shown}`) }));
      const field = screen.getByRole('textbox', { name: 'Total' });
      await user.clear(field);
      await user.type(field, `${total}{Enter}`);
      await waitFor(() => expect(bodies).toHaveLength(1));
      return bodies[0];
    }

    it('FE-COSTS-SOLO-007: a row added there is paid by you once it has a total', async () => {
      const body = await typeTotal(museum({ total_price: 0, payers: [], members: [] }), '0,00', '12');
      expect(body).toEqual({ total_price: 12, payers: [{ user_id: 1, amount: 12 }] });
      expect(await screen.findByRole('button', { name: /^Total: 12,00/ })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Still to pay' })).toBeNull();
    });

    it('FE-COSTS-SOLO-008: a paid total stays editable and what you paid follows it', async () => {
      const body = await typeTotal(museum(), '40,00', '55.5');
      expect(body).toEqual({ total_price: 55.5, payers: [{ user_id: 1, amount: 55.5 }] });
    });

    it('FE-COSTS-SOLO-009: an expense still to pay stays so when its total changes', async () => {
      const body = await typeTotal(museum({ payers: [] }), '40,00', '50');
      expect(body).toEqual({ total_price: 50 });
    });

    it('FE-COSTS-SOLO-010: a paid total split by amount or receipt opens the expense instead', async () => {
      const mine = { user_id: 1, username: 'alice', amount: 40 };
      const user = userEvent.setup();
      mount([museum({ members: [mine] as unknown as BudgetItem['members'] })]);
      await user.click(await screen.findByRole('button', { name: /^Total: 40,00/ }));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });
  });
});
