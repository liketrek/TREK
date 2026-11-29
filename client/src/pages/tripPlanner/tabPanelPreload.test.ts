import { describe, expect, it, vi } from 'vitest';
import { TAB_PANEL_LOADS } from './tabPanelPreload';

vi.mock('../../components/Planner/ReservationsPanel', () => ({ default: 'reservations' }));
vi.mock('../../components/Packing/PackingListPanel', () => ({ default: 'packing' }));
vi.mock('../../components/Todo/TodoListPanel', () => ({ default: 'todo' }));
vi.mock('../../components/Files/FileManager', () => ({ default: 'files' }));
vi.mock('../../components/Budget/CostsPanel', () => ({ default: 'costs' }));
vi.mock('../../components/Collab/CollabPanel', () => ({ default: 'collab' }));

describe('tabPanelPreload', () => {
  it('FE-PAGE-PLANNER-PRELOAD-001: loads the module of every tab panel', async () => {
    const loaded = (await Promise.all(TAB_PANEL_LOADS.map((load) => load()))) as Array<{ default: string }>;
    expect(loaded.map((m) => m.default)).toEqual(['reservations', 'packing', 'todo', 'files', 'costs', 'collab']);
  });
});
