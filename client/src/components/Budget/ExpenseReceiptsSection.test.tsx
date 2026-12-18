// FE-BUDGET-RECEIPTS-001
import userEvent from '@testing-library/user-event';

import { buildTripFile } from '../../../tests/helpers/factories';
import { render, screen } from '../../../tests/helpers/render';
import type { BudgetItemReceipt } from '../../types';
import { ExpenseReceiptsSection } from './ExpenseReceiptsSection';

const longName = (prefix: string) => `${prefix}-${'a'.repeat(64)}.pdf`;

function receipt(original_name: string): BudgetItemReceipt {
  return { id: 3, filename: 'r.pdf', original_name, url: '/uploads/r.pdf' };
}

describe('ExpenseReceiptsSection', () => {
  it('FE-BUDGET-RECEIPTS-001: long receipt, pending and linkable file names show in full in a tooltip on hover', async () => {
    const user = userEvent.setup();
    const names = [longName('receipt'), longName('pending'), longName('trip')];
    render(
      <ExpenseReceiptsSection
        className=""
        receipts={[receipt(names[0])]}
        pendingFiles={[new File(['x'], names[1])]}
        uploading={false}
        linkable={[buildTripFile({ id: 9, original_name: names[2] })]}
        onPick={vi.fn()}
        onLink={vi.fn()}
        onPreview={vi.fn()}
        onRemove={vi.fn()}
        onRemovePending={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Link' }));
    for (const name of names) {
      const label = screen.getByText(name);
      await user.hover(label);
      expect(await screen.findByRole('tooltip')).toHaveTextContent(name);
      await user.unhover(label);
    }
  });
});
