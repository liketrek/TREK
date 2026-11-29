// FE-MOB-PLACESHEETSHELL-001 to FE-MOB-PLACESHEETSHELL-005: the frame of the one place view
// on the phone, the same from All places and from a list.
import { fireEvent, render, screen } from '../../../../tests/helpers/render';
import MPlaceSheetShell from './MPlaceSheetShell';

const t = (k: string) => k;

type Props = Parameters<typeof MPlaceSheetShell>[0];

function setup(over: Partial<Props> = {}) {
  const onClose = vi.fn();
  render(
    <MPlaceSheetShell
      open
      name="Colosseum"
      category={{ name: 'Sights', color: '#123456', icon: 'landmark' }}
      cover={null}
      seed={3}
      address="Piazza del Colosseo"
      lat={41.89}
      lng={12.49}
      onClose={onClose}
      t={t}
      {...over}
    >
      <p>the body</p>
    </MPlaceSheetShell>
  );
  return { onClose };
}

describe('MPlaceSheetShell', () => {
  it('FE-MOB-PLACESHEETSHELL-001: the cover names the place, its category and where it is, the body follows', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Colosseum' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Colosseum' })).toBeInTheDocument();
    expect(screen.getByText('Sights')).toBeInTheDocument();
    expect(screen.getByText('Piazza del Colosseo')).toBeInTheDocument();
    expect(screen.getByText('the body')).toBeInTheDocument();
    expect(document.querySelector('[role="dialog"] img')).toBeNull();
  });

  it('FE-MOB-PLACESHEETSHELL-002: a picture covers the band, the controls sit before close, which closes', () => {
    const { onClose } = setup({
      cover: '/uploads/c.jpg',
      controls: (
        <button type="button" aria-label="change picture">
          x
        </button>
      ),
    });
    expect(document.querySelector('[role="dialog"] img')).toHaveAttribute('src', '/uploads/c.jpg');
    const close = screen.getByRole('button', { name: 'common.close' });
    const control = screen.getByRole('button', { name: 'change picture' });
    expect(control.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('FE-MOB-PLACESHEETSHELL-003: a head replaces the name, and a footer gets its own row', () => {
    setup({ head: <input aria-label="name field" />, footer: <button type="button">save it</button> });
    expect(screen.queryByRole('heading', { name: 'Colosseum' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'name field' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'save it' })).toBeInTheDocument();
  });

  it('FE-MOB-PLACESHEETSHELL-004: without a name or a category the cover stays bare', () => {
    setup({ name: null, category: null });
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByText('Sights')).toBeNull();
    expect(screen.queryByText('Piazza del Colosseo')).toBeNull();
  });
});

describe('MPlaceSheetShell closed', () => {
  it('FE-MOB-PLACESHEETSHELL-005: a sheet that was never open draws nothing', () => {
    setup({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('the body')).toBeNull();
  });
});
