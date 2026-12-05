import type { ReactNode } from 'react';
import type { Category, TranslationFn } from '../../../types';
import { FIELD_AREA_CLS, FIELD_CLS, FORM_LABEL_CLS, FormSheetSection } from '../trip/sheets/PlSheetChrome';
import MCollCategoryPicker from './MCollCategoryPicker';

interface MCollPlaceFieldsProps {
  name: string;
  onName: (name: string) => void;
  address: string;
  onAddress: (address: string) => void;
  categoryId: number | null;
  onCategory: (id: number | null) => void;
  categories: Category[];
  afterAddress?: ReactNode;
  t: TranslationFn;
}

export default function MCollPlaceFields({
  name,
  onName,
  address,
  onAddress,
  categoryId,
  onCategory,
  categories,
  afterAddress,
  t,
}: MCollPlaceFieldsProps) {
  return (
    <FormSheetSection>
      <label className="block space-y-1.5">
        <span className={`block ${FORM_LABEL_CLS}`}>{t('common.name')}</span>
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder={t('places.formNamePlaceholder')}
          className={FIELD_CLS}
          aria-required="true"
        />
      </label>
      <label className="mt-3 block space-y-1.5">
        <span className={`block ${FORM_LABEL_CLS}`}>{t('places.formAddress')}</span>
        <input
          value={address}
          onChange={(e) => onAddress(e.target.value)}
          placeholder={t('places.formAddressPlaceholder')}
          className={FIELD_CLS}
        />
      </label>
      {afterAddress}
      <div className="mt-3 space-y-1.5">
        <div className={FORM_LABEL_CLS}>{t('collections.category')}</div>
        <MCollCategoryPicker categories={categories} value={categoryId} onChange={onCategory} t={t} />
      </div>
    </FormSheetSection>
  );
}

export function MCollPlaceDescription({
  value,
  onChange,
  t,
}: {
  value: string;
  onChange: (value: string) => void;
  t: TranslationFn;
}) {
  return (
    <FormSheetSection title={t('collections.description')}>
      <textarea
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={t('collections.description')}
        placeholder={t('collections.descriptionPlaceholder')}
        className={`${FIELD_AREA_CLS} block`}
      />
    </FormSheetSection>
  );
}
