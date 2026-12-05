import { Link2, Trash2 } from 'lucide-react'
import type { CollectionLink } from '@trek/shared'
import type { TranslationFn } from '../../../types'
import MIconBtn from '../../components/MIconBtn'
import { AddFieldButton, FIELD_CLS } from '../trip/sheets/PlSheetChrome'

interface MCollLinksEditorProps {
  links: CollectionLink[]
  onChange: (links: CollectionLink[]) => void
  t: TranslationFn
}

/** Label and URL fields for list and place links. */
export default function MCollLinksEditor({ links, onChange, t }: MCollLinksEditorProps) {
  const setLink = (i: number, patch: Partial<CollectionLink>) =>
    onChange(links.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))

  return (
    <div className="flex flex-col gap-2">
      {links.map((l, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            value={l.label ?? ''}
            onChange={e => setLink(i, { label: e.target.value })}
            placeholder={t('collections.linkLabel')}
            aria-label={t('collections.linkLabel')}
            className={`${FIELD_CLS} basis-1/3`}
          />
          <input
            dir="ltr"
            value={l.url}
            onChange={e => setLink(i, { url: e.target.value })}
            placeholder="https://…"
            aria-label={t('collections.links')}
            inputMode="url"
            className={`${FIELD_CLS} flex-1`}
          />
          <MIconBtn variant="neutral" size={40} ariaLabel={t('common.delete')} onClick={() => onChange(links.filter((_, idx) => idx !== i))}>
            <Trash2 size={15} aria-hidden />
          </MIconBtn>
        </div>
      ))}
      <AddFieldButton icon={Link2} label={t('collections.addLink')} onClick={() => onChange([...links, { url: '' }])} />
    </div>
  )
}
