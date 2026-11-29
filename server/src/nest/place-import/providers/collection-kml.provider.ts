/**
 * A KML or KMZ map (Google My Maps, Google Earth) read into the list file it
 * amounts to (PLC-22), the way a GPX is: nothing is written here, the file
 * goes back to the browser and comes in again through the list import, so a
 * map passes the same contract and the same one transaction as any list file.
 *
 * A list holds points. A placemark with a line or an area, or with no
 * geometry at all, is reported with its reason instead of being guessed into
 * a pin. Each place keeps the folder it sat in beside the file, for a later
 * mapping onto categories or labels; nothing reads it yet.
 */
import { CollectionMapError, KmlReadError, type KmlDocumentRead, type ParsedKmlPlacemark } from '../place-import.types';
import { KmlProvider } from './kml.provider';
import { Injectable } from '@nestjs/common';
import {
  COLLECTION_FILE_FORMAT,
  COLLECTION_FILE_VERSION,
  MAX_COLLECTION_FILE_BYTES,
  MAX_COLLECTION_FILE_PLACES,
  collectionFilePlaceSchema,
  type CollectionFilePlace,
  type CollectionMapReadResult,
  type CollectionMapSkipReason,
} from '@trek/shared';

import path from 'path';

const MAP_EXTENSIONS = new Set(['.kml', '.kmz']);

/** The list's name: the file's own name without its extension, or a plain one when that is empty. */
function listNameOf(fileName: string): string {
  return (
    path
      .basename(fileName)
      .replace(/\.km[lz]$/i, '')
      .trim()
      .slice(0, 120) || 'KML import'
  );
}

/** Why a placemark cannot be a place of a list, or null for a pin. */
function reasonToLeaveOut(placemark: ParsedKmlPlacemark): CollectionMapSkipReason | null {
  if (placemark.routeGeometry !== null) return 'line';
  if (placemark.lat === null || placemark.lng === null) return 'no_point';
  return null;
}

/** The placemarks of a read map as a list file, every one left out named with its reason. */
export function kmlToCollectionFile(read: KmlDocumentRead, fileName: string): CollectionMapReadResult {
  const places: CollectionFilePlace[] = [];
  const folders: Array<string | null> = [];
  const skipped: CollectionMapReadResult['skipped'] = [];
  for (const [index, placemark] of read.placemarks.entries()) {
    const folder = placemark.folderName ?? null;
    const place =
      reasonToLeaveOut(placemark) ??
      collectionFilePlaceSchema.safeParse({
        // Unnamed pins are numbered by their place in the document, as the trip import names them.
        name: (placemark.name || `Placemark ${index + 1}`).slice(0, 500),
        description: placemark.description ? placemark.description.slice(0, 5000) : null,
        lat: placemark.lat,
        lng: placemark.lng,
      });
    if (typeof place === 'string' || !place.success) {
      skipped.push({ name: placemark.name, folder, reason: typeof place === 'string' ? place : 'invalid' });
      continue;
    }
    places.push(place.data);
    folders.push(folder);
  }

  if (places.length > MAX_COLLECTION_FILE_PLACES) {
    throw new CollectionMapError('too-many-places', `That map file has more than ${MAX_COLLECTION_FILE_PLACES} places`);
  }
  const file = {
    format: COLLECTION_FILE_FORMAT,
    version: COLLECTION_FILE_VERSION,
    name: listNameOf(fileName),
    places,
  } as const;
  // What comes back has to fit the import's body again, which takes a list file of this size.
  if (Buffer.byteLength(JSON.stringify(file), 'utf8') > MAX_COLLECTION_FILE_BYTES) {
    throw new CollectionMapError('too-large', 'That map file holds more text than a list file can take');
  }
  return { file, folders, skipped };
}

/** KML and KMZ for lists: the trip import's reader (and its KMZ size cap), its placemarks as a list file. */
@Injectable()
export class CollectionKmlProvider {
  constructor(private readonly kml: KmlProvider) {}

  async read(fileBuffer: Buffer, fileName: string): Promise<CollectionMapReadResult> {
    if (!MAP_EXTENSIONS.has(path.extname(fileName).toLowerCase())) {
      throw new CollectionMapError('not-map', 'Please upload a .kml or .kmz file');
    }
    let read: KmlDocumentRead;
    try {
      read = await this.kml.readMapFile(fileBuffer, fileName);
    } catch (err) {
      if (!(err instanceof KmlReadError)) throw err;
      throw new CollectionMapError(err.reason === 'archive_too_large' ? 'too-large' : 'unreadable', err.message);
    }
    return kmlToCollectionFile(read, fileName);
  }
}
