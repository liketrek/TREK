import { tripTagKey } from '@trek/shared';
import { Tag } from 'lucide-react';
import { useTranslation } from '../../i18n';
import CustomSelect from '../shared/CustomSelect';

export default function TripTagFilter({
  tags,
  selected,
  onChange,
  className = '',
}: {
  tags: readonly string[];
  selected: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!tags.length) return null;
  const icon = <Tag size={14} aria-hidden />;
  return (
    <div className={`min-w-0 max-w-48 ${className}`}>
      <CustomSelect
        ariaLabel={t('dashboard.tags.filter')}
        value={selected}
        onChange={(value) => onChange(String(value))}
        options={[
          { value: '', label: t('dashboard.tags.all'), icon },
          ...tags.map((tag) => ({ value: tripTagKey(tag), label: tag, icon })),
        ]}
        size="sm"
        menuFit="content"
        searchable={tags.length > 8}
      />
    </div>
  );
}
