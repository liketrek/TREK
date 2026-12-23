import { useTranslation } from '../../i18n';
import { useTripStore } from '../../store/tripStore';
import type { BudgetItem } from '../../types';
import { useToast } from '../shared/Toast';

/**
 * The patch a total typed into the Costs table saves. With `soloPayer`, the one
 * traveller of a trip that tracks paid and still to pay (#3474), a row getting
 * its first total starts as paid like an expense from the dialog, and the amount
 * they paid follows the total. One left still to pay stays that way.
 */
export function tableTotalPatch(
  item: BudgetItem | undefined,
  total: number,
  soloPayer: number | null
): Pick<BudgetItem, 'total_price' | 'payers'> {
  const paid = (item?.payers || []).some((p) => p.amount !== 0);
  if (soloPayer === null || !item || (item.total_price && !paid)) return { total_price: total };
  return { total_price: total, payers: total === 0 ? [] : [{ user_id: soloPayer, amount: total }] };
}

/** The Costs table's own writes: one cell at a time, and an empty row to type into. */
export function useCostsTableWrites(tripId: number, soloPayer: number | null, onSaved: () => void) {
  const { t } = useTranslation();
  const toast = useToast();
  const budgetItems = useTripStore((s) => s.budgetItems);
  const addBudgetItem = useTripStore((s) => s.addBudgetItem);
  const updateBudgetItem = useTripStore((s) => s.updateBudgetItem);

  const updateFromTable = async (id: number, patch: Partial<BudgetItem>) => {
    const item = budgetItems.find((e) => e.id === id);
    const total = patch.total_price === undefined ? {} : tableTotalPatch(item, patch.total_price, soloPayer);
    try {
      await updateBudgetItem(tripId, id, { ...patch, ...total });
      onSaved();
    } catch {
      toast.error(t('common.unknownError'));
    }
  };

  const addFromTable = async (category: string, expenseDate: string | null) => {
    try {
      return await addBudgetItem(tripId, {
        name: t('budget.newEntry'),
        category,
        total_price: 0,
        expense_date: expenseDate,
      });
    } catch {
      toast.error(t('common.unknownError'));
      return null;
    }
  };

  return { updateFromTable, addFromTable };
}
