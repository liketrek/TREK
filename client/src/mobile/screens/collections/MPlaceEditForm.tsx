import type { PlaceEditState } from '../../../components/Collections/usePlaceEdit';
import { NumericInput } from '../../../components/shared/NumericInput';
import type { Category, TranslationFn } from '../../../types';
import { FIELD_CLS, FormSheetSection } from '../trip/sheets/PlSheetChrome';
import MCollPlaceFields, { MCollPlaceDescription } from './MCollPlaceFields';

/**
 * Editing a place of All places on the phone, the desktop form's twin: name and
 * category, address, position and description, made on every copy the reader may
 * edit. Save and cancel sit in the sheet's bottom row.
 */
export default function MPlaceEditForm({
  edit,
  categories,
  t,
}: {
  edit: PlaceEditState;
  categories: Category[];
  t: TranslationFn;
}) {
  const { draft, target } = edit;
  if (!draft || !target) return null;
  return (
    <>
      <MCollPlaceFields
        name={draft.name}
        onName={(value) => edit.set('name', value)}
        address={draft.address}
        onAddress={(value) => edit.set('address', value)}
        categories={categories}
        categoryId={draft.categoryId}
        onCategory={(id) => edit.set('categoryId', id)}
        t={t}
      />
      <MCollPlaceDescription value={draft.description} onChange={(value) => edit.set('description', value)} t={t} />
      <FormSheetSection title={t('collections.coordinates')}>
        <div className="grid grid-cols-2 gap-2">
          <NumericInput
            mode="signed"
            value={draft.lat}
            onValueChange={(v) => edit.set('lat', v)}
            aria-label={t('places.formLat')}
            placeholder={t('places.formLat')}
            className={FIELD_CLS}
          />
          <NumericInput
            mode="signed"
            value={draft.lng}
            onValueChange={(v) => edit.set('lng', v)}
            aria-label={t('places.formLng')}
            placeholder={t('places.formLng')}
            className={FIELD_CLS}
          />
        </div>
      </FormSheetSection>
    </>
  );
}
