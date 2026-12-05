import type { AssistantChangePreview, AssistantPlanEdits } from '@trek/shared';
import { assistantPlanEditsSchema, parsePlaceHours, placeOpeningHoursSchema } from '@trek/shared';
import { useCallback, useEffect, useState } from 'react';

import { useIsPhone } from '../../hooks/useIsPhone';
import { useTranslation } from '../../i18n';
import { useAssistantStore } from '../../store/assistantStore';
import { useTripStore } from '../../store/tripStore';
import PlaceFormModal from '../Planner/PlaceFormModal';
import { DEFAULT_FORM, formPin, type PlaceFormData } from '../Planner/PlaceFormModal.helpers';
import { planField } from './assistantPlanFieldsModel';
import { useAssistantView } from './assistantViewContext';

type PlacePatch = NonNullable<AssistantPlanEdits['place']>;

function originalForm(preview: AssistantChangePreview, rawArgs: unknown, categoryId: number | null): PlaceFormData {
  const args = rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const value = (key: string) => (typeof args[key] === 'string' ? args[key] : '');
  const point = preview.effect?.place;
  const coordinate = (key: 'lat' | 'lng') => String(typeof args[key] === 'number' ? args[key] : (point?.[key] ?? ''));
  const text = (key: 'address' | 'description') => value(key) || planField(preview, key) || '';
  const hours = placeOpeningHoursSchema.safeParse(args.opening_hours);
  return {
    ...DEFAULT_FORM,
    name: value('name') || point?.name || preview.subject,
    address: text('address'),
    description: text('description'),
    lat: coordinate('lat'),
    lng: coordinate('lng'),
    category_id: String(categoryId ?? ''),
    place_time: planField(preview, 'time') ?? '',
    end_time: planField(preview, 'endTime') ?? '',
    assignment_notes: planField(preview, 'notes') ?? '',
    notes: value('place_notes'),
    google_place_id: value('google_place_id'),
    google_ftid: value('google_ftid'),
    osm_id: value('osm_id'),
    amap_poi_id: value('amap_poi_id'),
    website: value('website'),
    phone: value('phone'),
    email: value('email'),
    opening_hours: hours.success ? JSON.stringify(hours.data) : '',
    image_url: value('image_url') || null,
    tags: Array.isArray(args.tags) ? args.tags.filter((tag): tag is number => Number.isInteger(tag)) : [],
  };
}

function restoreDraft(form: PlaceFormData, edits: AssistantPlanEdits | undefined): PlaceFormData {
  const { lat, lng, place_notes, opening_hours, ...place } = edits?.place ?? {};
  const restored = Object.fromEntries(Object.entries(place).map(([field, value]) => [field, value ?? '']));
  return {
    ...form,
    ...restored,
    ...(lat === undefined ? {} : { lat: String(lat ?? '') }),
    ...(lng === undefined ? {} : { lng: String(lng ?? '') }),
    ...(place_notes === undefined ? {} : { notes: place_notes ?? '' }),
    ...(opening_hours === undefined ? {} : { opening_hours: opening_hours ? JSON.stringify(opening_hours) : '' }),
    ...visitDraft(edits ?? {}),
  };
}

function visitDraft({ startTime, endTime, notes, categoryId }: AssistantPlanEdits): Partial<PlaceFormData> {
  return {
    ...(startTime === undefined ? {} : { place_time: startTime ?? '' }),
    ...(endTime === undefined ? {} : { end_time: endTime ?? '' }),
    ...(notes === undefined ? {} : { assignment_notes: notes ?? '' }),
    ...(categoryId === undefined ? {} : { category_id: String(categoryId ?? '') }),
  };
}

function placeValues(form: PlaceFormData): PlacePatch {
  const position = formPin(form);
  return {
    name: form.name.trim(),
    description: form.description || null,
    address: form.address || null,
    lat: position?.lat ?? null,
    lng: position?.lng ?? null,
    google_place_id: form.google_place_id || null,
    google_ftid: form.google_ftid || null,
    osm_id: form.osm_id || null,
    amap_poi_id: form.amap_poi_id || null,
    place_notes: form.notes || null,
    website: form.website.trim() || null,
    phone: form.phone?.trim() || null,
    email: form.email?.trim() || null,
    opening_hours: parsePlaceHours(form.opening_hours),
    image_url: form.image_url || null,
    tags: form.tags ?? [],
  };
}

function changesOf(form: PlaceFormData, original: PlaceFormData, existing: boolean): AssistantPlanEdits {
  const edits: AssistantPlanEdits = {};
  if (form.place_time !== original.place_time) edits.startTime = form.place_time || null;
  if (form.end_time !== original.end_time) edits.endTime = form.end_time || null;
  if (form.assignment_notes !== original.assignment_notes) edits.notes = form.assignment_notes || null;
  if (!existing) {
    if (form.category_id !== original.category_id)
      edits.categoryId = form.category_id ? Number(form.category_id) : null;
    const previous = placeValues(original);
    const changed = Object.entries(placeValues(form)).filter(
      ([field, value]) => JSON.stringify(previous[field as keyof PlacePatch]) !== JSON.stringify(value)
    );
    if (changed.length) edits.place = Object.fromEntries(changed);
  }
  return edits;
}

export default function AssistantPlaceProposal({
  preview,
  args,
  edits,
  disabled,
  onEdit,
  onClose,
}: {
  preview: AssistantChangePreview;
  args: unknown;
  edits: AssistantPlanEdits | undefined;
  disabled: boolean;
  onEdit: (edits: AssistantPlanEdits) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { tripId, variant } = useAssistantView();
  const phone = useIsPhone();
  const previewEdit = useAssistantStore((s) => s.previewPlanEdit);
  const categories = useTripStore((s) => s.categories);
  const dayAssignments = useTripStore((s) => (preview.dayId == null ? undefined : s.assignments[preview.dayId]));
  const currentPlace = useTripStore((s) => s.places.find((place) => place.id === preview.effect?.placeId));
  const existing = preview.verbKey === 'assignPlace';
  const [original] = useState(() => {
    const categoryId =
      preview.effect?.place?.categoryId ??
      currentPlace?.category_id ??
      categories.find((category) => category.name === planField(preview, 'category'))?.id ??
      null;
    const form = originalForm(preview, args, categoryId);
    return existing && currentPlace ? { ...form, name: currentPlace.name, address: currentPlace.address ?? '' } : form;
  });
  const [initialForm] = useState(() => restoreDraft(original, edits));
  const { toolCallId } = preview;
  const onPreview = useCallback(
    (form: PlaceFormData) => {
      if (!existing && (form.lat || form.lng) && !formPin(form)) return;
      const parsed = assistantPlanEditsSchema.safeParse(changesOf(form, original, existing));
      if (parsed.success) previewEdit(tripId, toolCallId, parsed.data);
    },
    [existing, original, previewEdit, toolCallId, tripId]
  );
  useEffect(() => () => previewEdit(tripId, toolCallId, null), [previewEdit, toolCallId, tripId]);
  const onSave = (form: PlaceFormData) => {
    if (!existing && (form.lat || form.lng) && !formPin(form)) throw new Error(t('places.saveError'));
    const parsed = assistantPlanEditsSchema.safeParse(changesOf(form, original, existing));
    if (!parsed.success) throw new Error(t('places.saveError'));
    onEdit(parsed.data);
  };

  return (
    <PlaceFormModal
      isOpen
      onClose={onClose}
      place={null}
      tripId={tripId}
      categories={categories}
      assignmentId={null}
      dayAssignments={dayAssignments}
      isMobile={phone || variant === 'fullscreen'}
      proposal={{ initialForm, existing, dayId: preview.dayId, disabled, onPreview, onSave }}
    />
  );
}
