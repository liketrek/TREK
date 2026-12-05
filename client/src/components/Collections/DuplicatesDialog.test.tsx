// FE-COMP-DUPEDIALOG-001 to FE-COMP-DUPEDIALOG-011
import userEvent from '@testing-library/user-event';
import React from 'react';

import { duplicatePair, duplicateSide } from '../../../tests/helpers/placesLibrary';
import { render, screen } from '../../../tests/helpers/render';
import { useTranslation } from '../../i18n/TranslationContext';
import DuplicatesDialog from './DuplicatesDialog';
import { pairKey } from './usePlaceDuplicates';

type Props = Omit<React.ComponentProps<typeof DuplicatesDialog>, 't'>;

const PAIR = duplicatePair();
const OTHER = duplicatePair({
  a: duplicateSide({ key: 'trip:7', name: 'Pantheon' }),
  b: duplicateSide({ key: 'trip:8', name: 'Pantheon Rome' }),
});

function Harness(props: Props): React.ReactElement {
  const { t } = useTranslation();
  return <DuplicatesDialog {...props} t={t} />;
}

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    pairs: [PAIR, OTHER],
    hasMore: false,
    loading: false,
    busy: null,
    lastMerge: null,
    onMerge: vi.fn(),
    onDismiss: vi.fn(),
    onUndo: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  const view = render(<Harness {...props} />);
  return { ...view, props };
}

describe('DuplicatesDialog', () => {
  it('FE-COMP-DUPEDIALOG-001: names itself and explains what keeping a side does', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Possible duplicates' })).toBeInTheDocument();
    expect(screen.getByText(/Keep one side to group both as one place of yours/)).toBeInTheDocument();
  });

  it('FE-COMP-DUPEDIALOG-002: lists a card per pair', () => {
    setup();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText('Colosseum')).toBeInTheDocument();
    expect(screen.getByText('Pantheon Rome')).toBeInTheDocument();
  });

  it('FE-COMP-DUPEDIALOG-003: with no pairs it says there are none', () => {
    setup({ pairs: [] });
    expect(screen.getByText('No possible duplicates.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText(/Keep one side/)).not.toBeInTheDocument();
  });

  it('FE-COMP-DUPEDIALOG-004: while loading with nothing yet it shows a spinner instead of the empty note', () => {
    setup({ pairs: [], loading: true });
    expect(screen.queryByText('No possible duplicates.')).not.toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).not.toBeNull();
  });

  it('FE-COMP-DUPEDIALOG-005: pairs already loaded stay visible while it reloads', () => {
    setup({ loading: true });
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('FE-COMP-DUPEDIALOG-006: tells that more pairs show up once these are done', () => {
    const more = setup({ hasMore: true });
    expect(screen.getByText('More show up once you are through these.')).toBeInTheDocument();
    more.unmount();
    setup({ hasMore: false });
    expect(screen.queryByText('More show up once you are through these.')).not.toBeInTheDocument();
  });

  it('FE-COMP-DUPEDIALOG-007: keeping a side and "not the same place" report the pair they belong to', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(screen.getAllByRole('button', { name: /Keep this one/ })[1]);
    expect(props.onMerge).toHaveBeenCalledWith(PAIR, 'b');
    await user.click(screen.getAllByRole('button', { name: 'Not the same place' })[1]);
    expect(props.onDismiss).toHaveBeenCalledWith(OTHER);
  });

  it('FE-COMP-DUPEDIALOG-008: only the pair being worked on is busy', () => {
    setup({ busy: pairKey(PAIR) });
    const [first, second] = screen.getAllByRole('article');
    for (const button of first.querySelectorAll('button')) expect(button).toBeDisabled();
    for (const button of second.querySelectorAll('button')) expect(button).toBeEnabled();
  });

  it('FE-COMP-DUPEDIALOG-009: the undo button appears only after a merge and takes it back', async () => {
    const user = userEvent.setup();
    const none = setup();
    expect(screen.queryByRole('button', { name: /Separate/ })).not.toBeInTheDocument();
    none.unmount();
    const { props } = setup({ lastMerge: { id: 3, name: 'Colosseum' } });
    await user.click(screen.getByRole('button', { name: 'Separate Colosseum again' }));
    expect(props.onUndo).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-DUPEDIALOG-010: the undo button is disabled while the undo runs', () => {
    setup({ lastMerge: { id: 3, name: 'Colosseum' }, busy: 'undo' });
    expect(screen.getByRole('button', { name: 'Separate Colosseum again' })).toBeDisabled();
  });

  it('FE-COMP-DUPEDIALOG-011: Close closes the dialog', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    const closes = screen.getAllByRole('button', { name: 'Close' });
    await user.click(closes[closes.length - 1]);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
