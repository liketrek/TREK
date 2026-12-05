// FE-MAP-PLACENAMESPILL-001 to FE-MAP-PLACENAMESPILL-002
import { fireEvent, render, screen, waitFor } from '../../../tests/helpers/render';
import { useSettingsStore } from '../../store/settingsStore';
import { PlaceNamesPill } from './PlaceNamesPill';

describe('PlaceNamesPill', () => {
  it('FE-MAP-PLACENAMESPILL-001: switches the place names setting on and off', async () => {
    const updateSetting = vi.fn(async (key: string, value: unknown) => {
      useSettingsStore.setState((s) => ({ settings: { ...s.settings, [key]: value } }));
    });
    useSettingsStore.setState((s) => ({ settings: { ...s.settings, map_place_labels: false }, updateSetting }));
    render(<PlaceNamesPill />);
    fireEvent.click(screen.getByRole('button', { name: 'Show place names' }));
    expect(updateSetting).toHaveBeenCalledWith('map_place_labels', true);
    expect(await screen.findByRole('button', { name: 'Hide place names' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('FE-MAP-PLACENAMESPILL-002: a save that fails turns the switch back', async () => {
    const updateSetting = vi.fn(async (key: string, value: unknown) => {
      useSettingsStore.setState((s) => ({ settings: { ...s.settings, [key]: value } }));
      throw new Error('Error saving setting');
    });
    useSettingsStore.setState((s) => ({ settings: { ...s.settings, map_place_labels: false }, updateSetting }));
    render(<PlaceNamesPill />);
    fireEvent.click(screen.getByRole('button', { name: 'Show place names' }));
    await waitFor(() => expect(useSettingsStore.getState().settings.map_place_labels).toBe(false));
    expect(screen.getByRole('button', { name: 'Show place names' })).toHaveAttribute('aria-pressed', 'false');
  });
});
