import type { PhotoCapture } from './heicCapture';

/** A converted journey photo, carrying the capture time and place its HEIC held (#3120). */
export type CapturedFile = File & { capture?: PhotoCapture };

/**
 * The capture fields a journey photo upload sends beside the file: `taken_at` as
 * an ISO instant, `lat` and `lng` as a pair. Nothing for a file that brought none,
 * which is every file but a converted HEIC: a JPEG keeps its own EXIF.
 */
export function captureFields(file: File): Array<[string, string]> {
  const capture = (file as CapturedFile).capture;
  if (!capture) return [];
  const fields: Array<[string, string]> = [];
  if (capture.takenAt) fields.push(['taken_at', capture.takenAt]);
  if (capture.lat !== null && capture.lng !== null) {
    // Seven decimals are a centimetre: plenty for a photo, and never an exponent.
    fields.push(['lat', capture.lat.toFixed(7)], ['lng', capture.lng.toFixed(7)]);
  }
  return fields;
}
