import type { TourFileLeftOut, TourGpxImportFields } from '@trek/shared';
import { AlertTriangle, Ban, Clock, FileDown, Layers, MapPin, Shapes } from 'lucide-react';
import { useId, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { OFM_POSITRON } from '../../constants/mapDefaults';
import { useTileUrl } from '../../hooks/useTileUrl';
import { useTranslation } from '../../i18n';
import { useSettingsStore } from '../../store/settingsStore';
import { computeMapViewport, TILE_SIZE_GL } from '../../utils/mapViewport';
import { formatDistance, formatElevation } from '../../utils/units';
import { MapViewAuto } from '../Map/MapViewAuto';
import { SoftPill } from '../Planner/planParts';
import ToggleSwitch from '../Settings/ToggleSwitch';
import {
  DialogButton,
  DialogFooter,
  DialogHeader,
  DialogSection,
  DialogShell,
  DialogTile,
  FooterSpacer,
  fs,
  NEUTRAL_TINT,
} from '../shared/DialogShell';
import { recordedDay, recordedMinutes } from './activity/tourActivityModel';
import { importFields, importMissing, useGpxImportChoices } from './gpxImportChoices';
import {
  GpxImportTypeSection,
  type GpxImportTypeFieldProps,
  type GpxPreviewSectionProps,
} from './GpxImportTypeSection';
import { InfoDot, TourNotice } from './tourParts';
import { formatPlannedTourDuration } from './tourPresentation';
import type { GpxPreviewFile, TourGpxImport } from './useTourGpxImport';

export interface GpxPreviewFrameProps {
  fileNames: readonly string[];
  busy: boolean;
  canImport: boolean;
  confirmLabel: string;
  onCancel: () => void;
  onImport: () => void;
  map: ReactNode;
  tracks: ReactNode;
  options: ReactNode;
}

const BADGE =
  'inline-flex flex-none items-center rounded-full bg-surface-secondary px-2 font-geist tabular-nums leading-[20px] text-content-secondary';
// Clear the map tools along the top of the compact card.
const COMPACT_MAP_PADDING = { top: 64, right: 24, bottom: 16, left: 24 }; // rtl-lint-disable: physical map viewport

/** ACT-01: when a track was recorded and how long it took, where every point carried a time. */
function RecordedBadge({ track }: { track: GpxPreviewFile['tracks'][number] }) {
  const { locale } = useTranslation();
  const minutes = recordedMinutes(track.started_at, track.ended_at);
  const day = recordedDay(track.started_at, locale);
  if (minutes === null || !day) return null;
  return (
    <span className={`${BADGE} gap-1`} data-testid="gpx-preview-recorded">
      <Clock size={10} strokeWidth={2.2} className="flex-none text-content-faint" />
      {day}
      <span className="text-content-faint">{formatPlannedTourDuration(minutes)}</span>
    </span>
  );
}

/**
 * One track of the file as a row: its number, its name, and what it measures
 * as badges; a track the trip holds says so. The number keeps the lines of a
 * file apart, they are imported one tour each and never joined.
 */
function PreviewTrackRow({
  name,
  number,
  track,
}: {
  name: string;
  number: number;
  track: GpxPreviewFile['tracks'][number];
}) {
  const { t } = useTranslation();
  const unit = useSettingsStore((state) => state.settings.distance_unit) ?? 'metric';
  const heights = track.elevation_gain_m != null && track.elevation_loss_m != null;
  return (
    <li
      data-testid="gpx-preview-track"
      data-duplicate={track.duplicate || undefined}
      className={`flex min-w-0 flex-col gap-1.5 rounded-[12px] border border-edge-faint bg-surface-card px-3 py-2.5 ${track.duplicate ? 'opacity-60' : ''}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="grid h-6 w-6 flex-none place-items-center rounded-full bg-edge font-geist font-semibold tabular-nums text-content ring-2 ring-surface-card"
          style={fs(11)}
        >
          {number}
        </span>
        <span className="min-w-0 flex-1 truncate font-semibold text-content" style={fs(13, 'body')}>
          {track.name || name}
        </span>
        {track.duplicate && <SoftPill tone="warning">{t('tours.import.previewDuplicate')}</SoftPill>}
        {track.adopts_track && <SoftPill>{t('tours.import.previewAdopts')}</SoftPill>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 ps-8" style={fs(11)}>
        <span className={BADGE}>{formatDistance(track.distance_km, unit)}</span>
        {heights ? (
          <>
            <span className={BADGE}>↑ {formatElevation(track.elevation_gain_m ?? 0, unit)}</span>
            <span className={BADGE}>↓ {formatElevation(track.elevation_loss_m ?? 0, unit)}</span>
          </>
        ) : (
          <span className={BADGE}>{t('tours.import.previewNoHeights')}</span>
        )}
        <span className={BADGE}>{t('tours.import.previewPoints', { count: track.point_count })}</span>
        <RecordedBadge track={track} />
      </div>
    </li>
  );
}

/** What all the files held besides their lines, summed by kind. */
function leftOutOf(files: readonly GpxPreviewFile[]): TourFileLeftOut {
  const sum = { points: 0, areas: 0, other: 0 };
  for (const { leftOut } of files) {
    if (!leftOut) continue;
    sum.points += leftOut.points;
    sum.areas += leftOut.areas;
    sum.other += leftOut.other;
  }
  return sum;
}

/**
 * #2969: the single points of the files (GPX waypoints, KML pins), which no
 * tour is made of, offered as places of the trip where the dialog's caller
 * asks for it.
 */
function PreviewPoints({ count, on, onToggle }: { count: number; on: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const hintId = useId();
  return (
    <div
      data-testid="gpx-preview-points"
      className="mt-2 flex items-center gap-2.5 rounded-[10px] border border-edge-faint bg-surface-card px-3 py-2"
    >
      <MapPin size={14} strokeWidth={2} className="flex-none text-content-muted" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-1.5 font-semibold text-content" style={fs(12.5, 'body')}>
          {t('tours.import.pointsAsPlaces')}
          <SoftPill>{t('tours.import.leftOutPoints', { count })}</SoftPill>
        </span>
        <span id={hintId} className="text-content-muted" style={fs(11.5, 'body')}>
          {t('tours.import.pointsAsPlacesHint')}
        </span>
      </div>
      <ToggleSwitch on={on} onToggle={onToggle} label={t('tours.import.pointsAsPlaces')} describedBy={hintId} />
    </div>
  );
}

/**
 * IO-02: what a file held besides its lines and does not take in, named
 * before the import so nothing goes missing unseen: a dashed card with each
 * kind as a counted badge, and why in the info dot. Its points only while
 * they are not added as places.
 */
function PreviewLeftOut({ leftOut }: { leftOut: TourFileLeftOut }) {
  const { t } = useTranslation();
  if (leftOut.points + leftOut.areas + leftOut.other === 0) return null;
  const kinds = [
    { key: 'points', count: leftOut.points, icon: MapPin, labelKey: 'tours.import.leftOutPoints' },
    { key: 'areas', count: leftOut.areas, icon: Shapes, labelKey: 'tours.import.leftOutAreas' },
    { key: 'other', count: leftOut.other, icon: Layers, labelKey: 'tours.import.leftOutOther' },
  ].filter(({ count }) => count > 0);
  return (
    <div
      data-testid="gpx-preview-left-out"
      className="mt-2 flex flex-wrap items-center gap-1.5 rounded-[10px] border border-dashed border-edge px-3 py-2"
    >
      <Ban size={13} strokeWidth={2} className="flex-none text-content-faint" aria-hidden="true" />
      <span className="me-0.5 font-semibold text-content-muted" style={fs(12, 'body')}>
        {t('tours.import.previewLeftOut')}
      </span>
      {kinds.map(({ key, count, icon: Icon, labelKey }) => (
        <SoftPill key={key} icon={<Icon size={10} strokeWidth={2.2} className="flex-none text-content-faint" />}>
          {t(labelKey, { count })}
        </SoftPill>
      ))}
      <span className="ms-auto">
        <InfoDot label={t('tours.import.previewLeftOut')} description={t('tours.import.previewLeftOutHint')} />
      </span>
    </div>
  );
}

/**
 * PAD-02: a GPX file shown before anything is stored. The whole course on a
 * map, every track with its measures, the tracks the trip already holds named
 * as skipped, and the type to import them as; a paddle import names its boat
 * and water, as a planned paddle tour does, a ski import its discipline
 * (SKI-02); a ride (HOR-02) says before anything is stored that its line stays
 * as recorded, gets no riding time and is not checked for access. Closing it
 * stores nothing. `initial` presets the type, as a recording imported for a
 * tour takes that tour's (ACT-01); left out, it is a hike. A KML or KMZ file
 * is shown the same way, with what it holds besides (IO-02). `offerPoints`
 * offers the file's single points as places (#2969); only the places column
 * asks for it, a recording picked for a tour is imported for its line alone.
 */
export default function TourGpxPreviewDialog({
  gpxImport,
  initial,
  offerPoints = false,
  frame,
  typeField,
  section,
}: {
  gpxImport: TourGpxImport;
  initial?: TourGpxImportFields;
  offerPoints?: boolean;
  frame?: ComponentType<GpxPreviewFrameProps>;
  typeField?: ComponentType<GpxImportTypeFieldProps>;
  section?: ComponentType<GpxPreviewSectionProps>;
}) {
  const { preview } = gpxImport;
  if (!preview) return null;
  return (
    <PreviewDialog
      gpxImport={gpxImport}
      files={preview}
      initial={initial ?? HIKE}
      offerPoints={offerPoints}
      frame={frame}
      typeField={typeField}
      section={section}
    />
  );
}

const HIKE: TourGpxImportFields = { tour_type: 'hike' };

/** A fresh line needs its type complete; a file of known lines can still be confirmed for its points alone. */
function canConfirm(fresh: number, addsPoints: boolean, typeComplete: boolean): boolean {
  return fresh > 0 ? typeComplete : addsPoints;
}

/** The points offered as places, and below them whatever else stays out. */
function PreviewExtras({
  leftOut,
  offerPoints,
  withPoints,
  onTogglePoints,
}: {
  leftOut: TourFileLeftOut;
  offerPoints: boolean;
  withPoints: boolean;
  onTogglePoints: () => void;
}) {
  return (
    <>
      {offerPoints && leftOut.points > 0 && (
        <PreviewPoints count={leftOut.points} on={withPoints} onToggle={onTogglePoints} />
      )}
      <PreviewLeftOut leftOut={withPoints ? { ...leftOut, points: 0 } : leftOut} />
    </>
  );
}

function PreviewDialog({
  gpxImport,
  files,
  initial,
  offerPoints,
  frame: Frame,
  typeField,
  section: Section = DialogSection,
}: {
  gpxImport: TourGpxImport;
  files: GpxPreviewFile[];
  initial: TourGpxImportFields;
  offerPoints: boolean;
  frame?: ComponentType<GpxPreviewFrameProps>;
  typeField?: ComponentType<GpxImportTypeFieldProps>;
  section?: ComponentType<GpxPreviewSectionProps>;
}) {
  const { t } = useTranslation();
  const labelId = useId();
  const tileUrl = useTileUrl(OFM_POSITRON);
  const choices = useGpxImportChoices(initial);
  const leftOut = useMemo(() => leftOutOf(files), [files]);
  // On by default where offered: a file with a route and its stops is usually meant as both.
  const [withPoints, setWithPoints] = useState(offerPoints);
  const addsPoints = withPoints && leftOut.points > 0;

  const tracks = files.flatMap((file) => file.tracks.map((track) => ({ file: file.file, track })));
  const fresh = tracks.filter(({ track }) => !track.duplicate).length;
  const lines = useMemo(
    () =>
      files.flatMap((file) =>
        file.tracks.map((track) => track.geometry.map(([lat, lng]): [number, number] => [lat, lng]))
      ),
    [files]
  );
  const focusPoints = useMemo(() => lines.flat(), [lines]);
  // The GL map can spend its first paint waiting for its style. Give the
  // compact preview an opening camera as well as a fit for the live map.
  const openingCamera = useMemo(() => {
    if (!Frame) return null;
    return computeMapViewport(
      focusPoints.map(([lat, lng]) => ({ lat, lng })),
      {
        tileSize: TILE_SIZE_GL,
        width: 280,
        height: 160,
        padding: COMPACT_MAP_PADDING,
      }
    );
  }, [Frame, focusPoints]);
  const canImport = canConfirm(fresh, addsPoints, importMissing(choices.chosen) === null) && !gpxImport.importing;
  const confirmLabel = fresh > 0 ? t('tours.import.previewConfirm', { count: fresh }) : t('tours.import.pointsConfirm');
  const fields = importFields(choices.chosen);
  const title = files.length === 1 ? files[0].file.name : t('tours.import.previewFiles', { count: files.length });

  const onImport = () => {
    void gpxImport.confirm(fields, { points: addsPoints });
  };
  const map = (
    <div
      data-testid="gpx-preview-map"
      className={`relative flex-none overflow-hidden rounded-[14px] border border-edge-faint ${Frame ? 'h-40' : 'h-[280px]'}`}
    >
      <MapViewAuto
        places={[]}
        route={lines}
        tileUrl={tileUrl}
        focusPoints={focusPoints}
        focusKey={files.map(({ file }) => file.name).join('|')}
        fitPadding={Frame ? COMPACT_MAP_PADDING : undefined}
        center={openingCamera?.center}
        zoom={openingCamera?.zoom}
        followSelection={false}
      />
    </div>
  );
  const trackList = (
    <Section label={t('tours.import.previewTracks', { count: tracks.length })}>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {tracks.map(({ file, track }, index) => (
          <PreviewTrackRow key={`${file.name}-${index}`} name={file.name} number={index + 1} track={track} />
        ))}
      </ul>
      <PreviewExtras
        leftOut={leftOut}
        offerPoints={offerPoints}
        withPoints={withPoints}
        onTogglePoints={() => setWithPoints((on) => !on)}
      />
      {fresh === 0 && !addsPoints && (
        <div className="mt-2">
          <TourNotice tone="warning" icon={<AlertTriangle size={13} strokeWidth={2} />}>
            {t('tours.import.previewAllDuplicates')}
          </TourNotice>
        </div>
      )}
    </Section>
  );
  const options = <GpxImportTypeSection choices={choices} TypeField={typeField} Section={Section} />;
  if (Frame) {
    return (
      <Frame
        fileNames={files.map(({ file }) => file.name)}
        busy={gpxImport.importing}
        canImport={canImport}
        confirmLabel={confirmLabel}
        onImport={onImport}
        onCancel={gpxImport.cancel}
        map={map}
        tracks={trackList}
        options={options}
      />
    );
  }

  return (
    <DialogShell
      onClose={gpxImport.cancel}
      labelledBy={labelId}
      width="editor"
      blocked={gpxImport.importing}
      header={
        <DialogHeader
          tile={
            <DialogTile>
              <FileDown size={20} strokeWidth={2} className="text-content" />
            </DialogTile>
          }
          tint={NEUTRAL_TINT}
          labelId={labelId}
          onClose={gpxImport.cancel}
          eyebrow={t('tours.import.previewTitle')}
          title={title}
          sub={t('tours.import.previewHint')}
          subWraps
        />
      }
      footer={
        <DialogFooter>
          <FooterSpacer />
          <DialogButton onClick={gpxImport.cancel} disabled={gpxImport.importing}>
            {t('common.cancel')}
          </DialogButton>
          <DialogButton
            variant="primary"
            data-testid="gpx-preview-import"
            icon={<FileDown size={14} strokeWidth={2} />}
            disabled={!canImport}
            onClick={onImport}
          >
            {confirmLabel}
          </DialogButton>
        </DialogFooter>
      }
    >
      {map}
      {trackList}
      {options}
    </DialogShell>
  );
}
