// FE-W4HEIC-001 to FE-W4HEIC-011
import { describe, it, expect, vi, beforeEach } from 'vitest'

const isHeic = vi.fn(async (_f: File) => true)
const heicTo = vi.fn(async (_opts: unknown) => new Blob(['jpeg'], { type: 'image/jpeg' }))
const readHeicCapture = vi.fn(async (_f: Blob): Promise<unknown> => null)

vi.mock('heic-to', () => ({
  isHeic: (f: File) => isHeic(f),
  heicTo: (opts: unknown) => heicTo(opts),
}))

vi.mock('./heicCapture', () => ({ readHeicCapture: (f: Blob) => readHeicCapture(f) }))

import { normalizeImageFile, normalizeJourneyPhotos } from './convertHeic'
import { captureFields, type CapturedFile } from './photoCapture'

beforeEach(() => {
  isHeic.mockClear()
  heicTo.mockClear()
  readHeicCapture.mockReset().mockResolvedValue(null)
  isHeic.mockResolvedValue(true)
})

describe('normalizeImageFile', () => {
  it('FE-W4HEIC-001: passes a plain jpeg straight through', async () => {
    const f = new File(['x'], 'photo.jpg', { type: 'image/jpeg' })
    await expect(normalizeImageFile(f)).resolves.toBe(f)
    expect(isHeic).not.toHaveBeenCalled()
  })

  it('FE-W4HEIC-002: converts a .heic file to jpeg and renames it', async () => {
    const f = new File(['x'], 'IMG_0042.HEIC', { type: '' })
    const out = await normalizeImageFile(f)

    expect(out).not.toBe(f)
    expect(out.name).toBe('IMG_0042.jpg')
    expect(out.type).toBe('image/jpeg')
    expect(heicTo).toHaveBeenCalledWith({ blob: f, type: 'image/jpeg', quality: 0.92 })
  })

  it('FE-W4HEIC-003: converts a .heif file too', async () => {
    const out = await normalizeImageFile(new File(['x'], 'scan.heif'))
    expect(out.name).toBe('scan.jpg')
  })

  it('FE-W4HEIC-004: detects heic by mime type when the name has no extension', async () => {
    const f = new File(['x'], 'clipboard', { type: 'image/heic' })
    const out = await normalizeImageFile(f)

    expect(heicTo).toHaveBeenCalled()
    // No .heic/.heif suffix to strip, so the name stays as-is.
    expect(out.name).toBe('clipboard')
    expect(out.type).toBe('image/jpeg')
  })

  it('FE-W4HEIC-005: returns the original when the magic bytes say it is not heic', async () => {
    isHeic.mockResolvedValue(false)
    const f = new File(['x'], 'mislabelled.heic')

    await expect(normalizeImageFile(f)).resolves.toBe(f)
    expect(heicTo).not.toHaveBeenCalled()
  })
})

describe('normalizeJourneyPhotos', () => {
  const capture = { takenAt: '2026-05-30T13:52:19.000Z', lat: 64.1466, lng: -21.9426 }

  it('FE-W4HEIC-006: normalizes a mixed list and keeps the order', async () => {
    const jpg = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    const heic = new File(['x'], 'b.heic')

    const out = await normalizeJourneyPhotos([jpg, heic])

    expect(out).toHaveLength(2)
    expect(out[0]).toBe(jpg)
    expect(out[1].name).toBe('b.jpg')
  })

  it('FE-W4HEIC-007: accepts a FileList-like object', async () => {
    const jpg = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    const fakeList = { 0: jpg, length: 1 } as unknown as FileList

    await expect(normalizeJourneyPhotos(fakeList)).resolves.toEqual([jpg])
  })

  it('FE-W4HEIC-008: a HEIC keeps its capture time and place on the converted file (#3120)', async () => {
    readHeicCapture.mockResolvedValue(capture)
    const heic = new File(['x'], 'IMG_1.HEIC')

    const [out] = await normalizeJourneyPhotos([heic])

    expect(readHeicCapture).toHaveBeenCalledWith(heic)
    expect((out as CapturedFile).capture).toEqual(capture)
    expect(captureFields(out)).toEqual([
      ['taken_at', '2026-05-30T13:52:19.000Z'],
      ['lat', '64.1466000'],
      ['lng', '-21.9426000'],
    ])
  })

  it('FE-W4HEIC-009: a JPEG is never read, and a HEIC without capture data carries none', async () => {
    const jpg = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    const [plain] = await normalizeJourneyPhotos([jpg])
    expect(readHeicCapture).not.toHaveBeenCalled()
    expect(captureFields(plain)).toEqual([])

    const [heic] = await normalizeJourneyPhotos([new File(['x'], 'b.heic')])
    expect((heic as CapturedFile).capture).toBeUndefined()
  })

  it('FE-W4HEIC-010: a cover or place image never carries a capture, a location least of all', async () => {
    readHeicCapture.mockResolvedValue(capture)

    const out = await normalizeImageFile(new File(['x'], 'cover.heic'))

    expect(readHeicCapture).not.toHaveBeenCalled()
    expect(captureFields(out)).toEqual([])
  })

  it('FE-W4HEIC-011: a reader that fails costs the capture, never the upload', async () => {
    readHeicCapture.mockRejectedValue(new Error('chunk failed to load'))

    const [out] = await normalizeJourneyPhotos([new File(['x'], 'c.heic')])

    expect(out.name).toBe('c.jpg')
    expect((out as CapturedFile).capture).toBeUndefined()
  })
})
