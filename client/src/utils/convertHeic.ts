import type { PhotoCapture } from './heicCapture'
import type { CapturedFile } from './photoCapture'

function looksLikeHeic(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return ext === 'heic' || ext === 'heif' || file.type === 'image/heic' || file.type === 'image/heif'
}

/** The HEIC as a JPEG, or null when the bytes are not a HEIC after all. */
async function convertHeic(file: File): Promise<File | null> {
  const { isHeic, heicTo } = await import('heic-to')
  if (!(await isHeic(file))) return null
  const blob = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 })
  const jpegName = file.name.replace(/\.(heic|heif)$/i, '.jpg')
  return new File([blob], jpegName, { type: 'image/jpeg' })
}

/**
 * A HEIC turned into a JPEG, anything else as it is. The JPEG carries no EXIF, so
 * covers and place images, which go through here, never take a location along.
 */
export async function normalizeImageFile(file: File): Promise<File> {
  if (!looksLikeHeic(file)) return file
  return (await convertHeic(file)) ?? file
}

/**
 * The HEIC's capture time and place, or null. The reader is a chunk of its own:
 * when it cannot be loaded the photo still goes up, only without them.
 */
async function readCapture(file: File): Promise<PhotoCapture | null> {
  try {
    const { readHeicCapture } = await import('./heicCapture')
    return await readHeicCapture(file)
  } catch {
    // A chunk that failed to load costs the capture, never the upload.
    return null
  }
}

/**
 * A journey photo made ready to upload. A HEIC is converted like any other image,
 * but its capture time and place are read first and travel on the converted file
 * (`capture`), since the conversion drops them; the upload hands them to the server,
 * which keeps them where the file itself has none. Only journey photos do this:
 * their place is what the journey map shows.
 */
async function normalizeJourneyPhoto(file: File): Promise<CapturedFile> {
  if (!looksLikeHeic(file)) return file
  const capture = await readCapture(file)
  const converted: CapturedFile | null = await convertHeic(file)
  if (!converted) return file
  if (capture) converted.capture = capture
  return converted
}

export async function normalizeJourneyPhotos(files: FileList | File[]): Promise<CapturedFile[]> {
  return Promise.all(Array.from(files).map(normalizeJourneyPhoto))
}
