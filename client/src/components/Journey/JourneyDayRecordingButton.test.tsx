// FE-JRN-DAY-RECORDING-BTN-001 to FE-JRN-DAY-RECORDING-BTN-007
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { buildRecordedDay } from '../../../tests/helpers/journeyRecording';
import { render, screen } from '../../../tests/helpers/render';
import JourneyDayRecordingButton from './JourneyDayRecordingButton';

const platform = vi.hoisted(() => ({ android: false }));
vi.mock('../../native/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../native/platform')>()),
  documentPickerAccept: (accept: string) => (platform.android ? '*/*' : accept),
}));

function renderButton(props: Partial<Parameters<typeof JourneyDayRecordingButton>[0]> = {}) {
  const onOpen = vi.fn();
  render(
    <JourneyDayRecordingButton
      day={undefined}
      canEdit
      canTakeOver={false}
      needsConnection={false}
      onOpen={onOpen}
      {...props}
    />
  );
  return onOpen;
}

describe('JourneyDayRecordingButton', () => {
  it('FE-JRN-DAY-RECORDING-BTN-001: a kept day shows how far it went and whose recording it is, and opens for an editor', async () => {
    const onOpen = renderButton({ day: buildRecordedDay() });
    const button = screen.getByTestId('journey-day-recording');
    expect(button).toHaveTextContent('1.5 km');
    expect(button.getAttribute('aria-label')).toMatch(/1\.5 km, taken over by marta/);
    await userEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-DAY-RECORDING-BTN-002: a viewer sees the kept day but cannot open it, and a running day says so', async () => {
    const onOpen = renderButton({ day: buildRecordedDay({ provisional: true, importedBy: null }), canEdit: false });
    const button = screen.getByTestId('journey-day-recording');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button.getAttribute('aria-label')).toMatch(/taken over on .*The day was still running then\./);
    await userEvent.click(button);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('FE-JRN-DAY-RECORDING-BTN-003: without a kept day an editor whose Dawarich answers may take it over', async () => {
    const onOpen = renderButton({ canTakeOver: true });
    await userEvent.click(screen.getByRole('button', { name: 'Take over recording' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-DAY-RECORDING-BTN-004: offline the offer stays, dimmed, and says why', async () => {
    const onOpen = renderButton({ needsConnection: true });
    const button = screen.getByTestId('journey-day-recording');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button.getAttribute('aria-label')).toMatch(/connection/);
    await userEvent.click(button);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('FE-JRN-DAY-RECORDING-BTN-005: nothing kept and nothing to offer draws nothing', () => {
    renderButton();
    expect(screen.queryByTestId('journey-day-recording')).toBeNull();
  });
  it('FE-JRN-DAY-RECORDING-BTN-006: a day kept from Dawarich and from a GPX file shows the file route the map draws', async () => {
    const onRemove = vi.fn();
    const onOpen = renderButton({
      day: buildRecordedDay({ provisional: true }),
      gpx: {
        day: buildRecordedDay({ id: 4, source: 'gpx', stats: { ...buildRecordedDay().stats, distanceMeters: 4200 } }),
        canImport: true,
        busy: false,
        onImport: vi.fn(),
        onRemove,
      },
    });
    const button = screen.getByTestId('journey-day-recording');
    expect(button).toHaveTextContent('4.2 km');
    expect(button.getAttribute('aria-label')).toMatch(/GPX$/);
    expect(button.querySelector('.bg-warning')).not.toBeNull();
    await userEvent.click(button);
    await userEvent.click(screen.getByText('Remove route'));
    expect(onRemove).toHaveBeenCalledTimes(1);
    await userEvent.click(button);
    expect(screen.queryByText('Take over recording')).toBeNull();
    await userEvent.click(screen.getByText('Recording of May 14'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-DAY-RECORDING-BTN-007: the GPX picker lets the Android app pick a file its provider calls binary', () => {
    const gpx = { day: undefined, canImport: true, busy: false, onImport: vi.fn(), onRemove: vi.fn() };
    platform.android = true;
    try {
      renderButton({ gpx });
      expect(document.querySelector('input[type="file"]')).toHaveAttribute('accept', '*/*');
    } finally {
      platform.android = false;
    }
  });
});
