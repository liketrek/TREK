import type { PlaceEditState } from '../../../components/Collections/usePlaceEdit';
import { NumericInput } from '../../../components/shared/NumericInput';
import type { Category, TranslationFn } from '../../../types';
import MCollCategoryPicker from './MCollCategoryPicker';
import { Eyebrow, INPUT_CLS, TEXTAREA_CLS } from './MCollSheetKit';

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
    <div className="flex flex-col pt-3">
      <Eyebrow className="mb-[6px]">{t('common.name').toUpperCase()}</Eyebrow>
      <MCollCategoryPicker
        variant="tile"
        categories={categories}
        value={draft.categoryId}
        onChange={(id) => edit.set('categoryId', id)}
        t={t}
      >
        <input value={draft.name} onChange={(e) => edit.set('name', e.target.value)} className={INPUT_CLS} />
      </MCollCategoryPicker>
      <Eyebrow className="mb-[6px] mt-[14px]">{t('places.formAddress').toUpperCase()}</Eyebrow>
      <input
        value={draft.address}
        onChange={(e) => edit.set('address', e.target.value)}
        placeholder={t('places.formAddressPlaceholder')}
        className={INPUT_CLS}
      />
      <Eyebrow className="mb-[6px] mt-[14px]">{t('collections.coordinates').toUpperCase()}</Eyebrow>
      <div className="flex gap-2">
        <NumericInput
          mode="signed"
          value={draft.lat}
          onValueChange={(v) => edit.set('lat', v)}
          placeholder={t('places.formLat')}
          className={INPUT_CLS}
        />
        <NumericInput
          mode="signed"
          value={draft.lng}
          onValueChange={(v) => edit.set('lng', v)}
          placeholder={t('places.formLng')}
          className={INPUT_CLS}
        />
      </div>
      <Eyebrow className="mb-[6px] mt-[14px]">{t('collections.description').toUpperCase()}</Eyebrow>
      <textarea
        rows={5}
        value={draft.description}
        onChange={(e) => edit.set('description', e.target.value)}
        placeholder={t('collections.descriptionPlaceholder')}
        className={TEXTAREA_CLS}
      />
    </div>
  );
}
