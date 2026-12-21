import { Bookmark, Image, Loader2, Search } from 'lucide-react'
import type { Collection } from '@trek/shared'
import type { TranslationFn } from '../../../types'
import { useListEditor } from '../../../components/Collections/useListEditor'
import { normalizeLinkUrl } from '../../../pages/collections/collectionsModel'
import MSheet from '../../components/MSheet'
import MCollColorSwatches from './MCollColorSwatches'
import MCollLinksEditor from './MCollLinksEditor'
import { SWATCH_COLORS } from './collectionsMobileModel'
import { LIST_ICONS, LIST_ICON_NAMES } from '../../../components/Collections/listIcons'
import { AddFieldButton, AMOUNT_FIELD_CLS, Eyebrow, FIELD_AREA_CLS, FORM_LABEL_CLS, FIELD_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection } from '../trip/sheets/PlSheetChrome'

// Scrims over the cover photo / Unsplash thumbs — fixed dark overlays in both themes.
const COVER_OVERLAY =
  'absolute inset-x-0 bottom-0 flex min-h-11 items-center gap-2 bg-[rgba(0,0,0,.55)] px-3 text-control font-semibold text-white' // theme-lint-disable
const PHOTO_CREDIT =
  'absolute inset-x-0 bottom-0 truncate bg-[rgba(0,0,0,.55)] px-[6px] py-1 text-start text-[0.625rem] text-white' // theme-lint-disable

interface MCollEditSheetProps {
  /** null = closed, 'new' = create, a Collection = edit that list. */
  target: Collection | 'new' | null
  onClose: () => void
  onCreated: (id: number) => void
  /** Owner-only: hands the id to the delete-confirm flow (sheet closes first). */
  onRequestDelete: (id: number) => void
  t: TranslationFn
}

/**
 * Create / edit a list: cover (upload or Unsplash search), name, colour,
 * description and links. Deleting goes through the shared confirm flow.
 */
export default function MCollEditSheet({ target, onClose, onCreated, onRequestDelete, t }: MCollEditSheetProps) {
  const {
    editing, fileRef, name, setName, color, setColor, icon, setIcon, description, setDescription, links, setLinks,
    coverPreview, coverQuery, setCoverQuery, coverResults, coverSearchError, searchingCover, saving, close, pickCover, searchCover, pickUnsplash, save,
  } = useListEditor({ target, onClose, onCreated, t, defaultColor: SWATCH_COLORS[0], holdLastTarget: true, normalizeLinkUrl })

  const title = t(editing ? 'collections.editListTitle' : 'collections.newList')
  const remove = editing && editing.is_owner !== false ? () => { onClose(); onRequestDelete(editing.id) } : undefined

  return (
    <MSheet
      open={target != null}
      onClose={close}
      ariaLabel={title}
      form
    >
      <FormSheetHeader
        icon={Bookmark}
        title={title}
        onClose={close}
        closeLabel={t('common.close')}
      />
      <FormSheetBody className="space-y-4">
        <FormSheetSection>
          <label className="block space-y-1.5">
            <span className={`block ${FORM_LABEL_CLS}`}>{t('collections.listName')}</span>
            <input value={name} onChange={e => setName(e.target.value)} placeholder={t('collections.listNamePlaceholder')} className={FIELD_CLS} />
          </label>
          <label className="mt-3 block space-y-1.5">
            <span className={`block ${FORM_LABEL_CLS}`}>{t('collections.description')}</span>
            <textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder={t('collections.descriptionPlaceholder')} className={FIELD_AREA_CLS} />
          </label>
        </FormSheetSection>

        <FormSheetSection title={t('collections.coverImage')}>
          {coverPreview ? (
            <button type="button" onClick={() => fileRef.current?.click()} className="relative block aspect-[3/1] min-h-20 w-full overflow-hidden rounded-xl">
              <img src={coverPreview} alt="" className="absolute inset-0 size-full object-cover" />
              <span className={COVER_OVERLAY}><Image size={15} aria-hidden /> {t('collections.changeCover')}</span>
            </button>
          ) : (
            <AddFieldButton icon={Image} label={t('collections.addCover')} onClick={() => fileRef.current?.click()} />
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            className="hidden"
            onChange={e => pickCover(e.target.files?.[0])}
          />
          <div className={`${AMOUNT_FIELD_CLS} mt-2 pe-1`}>
            <input
              value={coverQuery}
              onChange={e => setCoverQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void searchCover() } }}
              enterKeyHint="search" placeholder={t('dashboard.unsplashSearchPlaceholder')}
              aria-label={t('dashboard.unsplashSearchPlaceholder')}
              className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-m-muted"
            />
            <button
              type="button"
              onClick={() => void searchCover()}
              disabled={searchingCover || (!coverQuery.trim() && !name.trim())}
              className="flex min-h-9 flex-none items-center gap-1.5 rounded-lg bg-m-ic px-2 text-caption font-medium text-m-ink disabled:opacity-40"
            >
              {searchingCover ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} strokeWidth={2} />} Unsplash
            </button>
          </div>
          {coverSearchError && <p role="alert" className="mt-1.5 px-1 text-caption font-medium text-danger">{coverSearchError}</p>}
          {coverResults.length > 0 && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              {coverResults.map(photo => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => pickUnsplash(photo)}
                  aria-label={photo.photographer || 'Unsplash'}
                  className="relative h-20 overflow-hidden rounded-[10px] border border-[color:var(--m-rowbr)]"
                  style={coverPreview === photo.url ? { boxShadow: 'inset 0 0 0 2px var(--m-act)' } : undefined}
                >
                  <img
                    src={photo.thumb}
                    alt={photo.description || ''}
                    title={photo.description || undefined}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  {photo.photographer && (
                    <span className={PHOTO_CREDIT}>
                      {photo.photographer}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </FormSheetSection>

        <FormSheetSection>
          <Eyebrow className="mb-1.5">{t('collections.listColor')}</Eyebrow>
          <MCollColorSwatches color={color} onPick={setColor} label={t('collections.listColor')} />

          <Eyebrow className="mb-1.5 mt-3">{t('collections.listIcon')}</Eyebrow>
          <div role="group" aria-label={t('collections.listIcon')} className="grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1">
            {LIST_ICON_NAMES.map(name => {
              const Icon = LIST_ICONS[name]
              const on = icon === name
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setIcon(name)}
                  aria-label={name}
                  aria-pressed={on}
                  className={`grid min-h-10 place-items-center rounded-[10px] ${on ? '' : 'bg-m-sheetop text-m-muted'}`}
                  style={on ? { color, background: `${color}26` } : undefined}
                >
                  <Icon size={17} strokeWidth={2} />
                </button>
              )
            })}
          </div>
        </FormSheetSection>
        <FormSheetSection title={t('collections.links')}>
          <MCollLinksEditor links={links} onChange={setLinks} t={t} />
        </FormSheetSection>
      </FormSheetBody>
      <FormSheetFooter
        onDelete={remove} deleteLabel={t('collections.deleteList')}
        onCancel={close} cancelLabel={t('common.cancel')}
        onSubmit={() => void save()} submitLabel={t(editing ? 'common.save' : 'collections.create')}
        submitDisabled={!name.trim() || saving}
      />
    </MSheet>
  )
}
