/**
 * The tabs' panels, loaded ahead once a trip is up and quiet, so the first
 * switch to a tab finds its code already here instead of drawing a skeleton and
 * building the panel in front of the user. The same modules plannerLazy.ts
 * loads on demand; asking twice for a module costs nothing.
 */
export const TAB_PANEL_LOADS: ReadonlyArray<() => Promise<unknown>> = [
  () => import('../../components/Planner/ReservationsPanel'),
  () => import('../../components/Packing/PackingListPanel'),
  () => import('../../components/Todo/TodoListPanel'),
  () => import('../../components/Files/FileManager'),
  () => import('../../components/Budget/CostsPanel'),
  () => import('../../components/Collab/CollabPanel'),
];
