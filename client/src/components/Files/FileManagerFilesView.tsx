import { Fragment, useId } from 'react'
import { LoaderCircle, Upload, Star } from 'lucide-react'
import type { FileManagerState } from './useFileManager'
import { FileRow } from './FileManagerRow'
import { usePluginViewContributions, PluginCardFooter } from '../Plugins/PluginContributions'
import EmptyState from '../shared/EmptyState'
import { DEFAULT_ALLOWED_FILE_TYPES } from '@trek/shared'

export function FilesView(S: FileManagerState) {
  const {
    can, trip, getRootProps, getInputProps, isDragActive, uploading, t, allowedFileTypes,
    files, filterType, setFilterType, filteredFiles,
  } = S
  const contribFor = usePluginViewContributions('files', S.tripId)
  const uploadHintId = useId()
  const formats = (allowedFileTypes || DEFAULT_ALLOWED_FILE_TYPES)
    .split(',').map(extension => extension.trim().toUpperCase()).filter(Boolean).join(', ')
  return (
    <>
      {/* Upload zone */}
      {can('file_upload', trip) && <div
        {...getRootProps({ role: 'button', 'aria-label': t('common.upload'), 'aria-describedby': uploadHintId, 'aria-busy': uploading })}
        className={`mx-7 mt-4 flex cursor-pointer flex-wrap items-center gap-3 rounded-2xl border border-dashed px-4 py-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent max-md:mx-4 ${isDragActive ? 'border-content-muted bg-surface-tertiary' : 'border-edge bg-surface-secondary hover:border-content-muted'}`}
      >
        <input {...getInputProps()} />
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-input text-content-muted">
          {uploading ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : <Upload size={18} aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p aria-live="polite" className="m-0 text-body font-semibold text-content">{t(uploading ? 'files.uploading' : 'files.dropzone')}</p>
          <p id={uploadHintId} className="mb-0 mt-1 text-caption text-content-muted">{formats}</p>
        </div>
        <div className="ms-auto flex shrink-0 flex-wrap items-center gap-2">
          <span className="rounded-full bg-surface-input px-2 py-0.5 text-[length:calc(11px*var(--fs-scale-caption,1))] font-medium leading-4 text-content-muted">{t('files.maxSize', { count: S.maxUploadMb })}</span>
          <span className="inline-flex min-h-9 items-center rounded-full bg-accent px-4 text-control font-semibold text-accent-text">{t('common.upload')}</span>
        </div>
      </div>}

      {/* Filter tabs */}
      <div className="md:!hidden" style={{ display: 'flex', gap: 4, padding: '12px 16px 0', flexShrink: 0, flexWrap: 'wrap' }}>
        {[
          { id: 'all', label: t('files.filterAll') },
          ...(files.some(f => f.starred) ? [{ id: 'starred', icon: Star }] : []),
          { id: 'pdf', label: t('files.filterPdf') },
          { id: 'image', label: t('files.filterImages') },
          { id: 'doc', label: t('files.filterDocs') },
          ...(files.some(f => f.note_id) ? [{ id: 'collab', label: t('files.filterCollab') || 'Collab' }] : []),
        ].map(tab => (
          <button type="button" key={tab.id} onClick={() => setFilterType(tab.id)} style={{
            padding: '4px 12px', borderRadius: 99, border: 'none', cursor: 'pointer', fontSize: 'calc(12px * var(--fs-scale-body, 1))',
            fontFamily: 'inherit', transition: 'all 0.12s',
            background: filterType === tab.id ? 'var(--accent)' : 'transparent',
            color: filterType === tab.id ? 'var(--accent-text)' : 'var(--text-muted)',
            fontWeight: filterType === tab.id ? 600 : 400,
          }}>{tab.icon ? <tab.icon size={13} fill={filterType === tab.id ? '#facc15' : 'none'} color={filterType === tab.id ? '#facc15' : 'currentColor'} /> : tab.label}</button>
        ))}
        <span style={{ marginInlineStart: 'auto', fontSize: 'calc(11.5px * var(--fs-scale-caption, 1))', color: 'var(--text-faint)', alignSelf: 'center' }}>
          {t('files.count', { count: filteredFiles.length })}
        </span>
      </div>

      {/* File list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 28px 16px' }} className="max-md:!px-4">
        {filteredFiles.length === 0 ? (
          <EmptyState scene="files" title={t('files.empty')} />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filteredFiles.map(file => {
              const contributions = contribFor(file.id)
              return (
                <Fragment key={file.id}>
                  <FileRow {...S} file={file} />
                  {contributions.length > 0 && <div style={{ padding: '0 4px' }}><PluginCardFooter items={contributions} tripId={S.tripId} /></div>}
                </Fragment>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}
