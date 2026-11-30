import { isNativeApp } from '../../native/platform';

type DeviceTier = 'lite' | 'full';

type MapDevice = Pick<Navigator, 'hardwareConcurrency' | 'userAgent'> & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};

export function mapDeviceTier(
  device: MapDevice | undefined = globalThis.navigator,
  native = isNativeApp(),
  finePointer = globalThis.matchMedia?.('(pointer: fine)').matches ?? false
): DeviceTier {
  if (native || !device) return 'lite';
  const { userAgent, hardwareConcurrency, deviceMemory, connection } = device;
  const webKit = /AppleWebKit/.test(userAgent) && !/(Chrome|Chromium)\//.test(userAgent);
  const ios = /iPhone|iPad|iPod/.test(userAgent);
  if (webKit || ios || connection?.saveData || !(hardwareConcurrency > 4)) return 'lite';
  if (deviceMemory !== undefined) return deviceMemory > 4 ? 'full' : 'lite';
  return finePointer && /Firefox\//.test(userAgent) ? 'full' : 'lite';
}
