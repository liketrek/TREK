import { focusRevealedEditor } from '../../../../components/shared/dialogFocus'
import { useMemo, useState, type ReactNode } from 'react'
import { selectionHaptic } from '../../../../native/haptics'
import type { LucideIcon } from 'lucide-react'
import {
  Briefcase, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronUp, EyeOff, HandHelping,
  Download, FileSpreadsheet, FileText, LayoutTemplate, ListPlus, MoreHorizontal, Package, Pencil, Plus, Printer, RotateCcw,
  Save as SaveIcon, Share2, Trash2, UserRound,
} from 'lucide-react'
import MDancingTrek from '../../../components/MDancingTrek'
import MSwipeRow, { type SwipeAction } from '../../../components/MSwipeRow'
import MSheet from '../../../components/MSheet'
import MIconBtn from '../../../components/MIconBtn'
import { useAuthStore } from '../../../../store/authStore'
import { useAddonStore } from '../../../../store/addonStore'
import type { PackingItem, TripMember } from '../../../../types'
import type { TripPlanner } from '../MTripShell'
import MConfirmSheet from '../../settings/MConfirmSheet'
import { FIELD_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection } from '../sheets/PlSheetChrome'
import { TabScroller } from './tabChrome'
import { katColor, packedOf } from '../../../../components/Packing/packingListPanel.helpers'
import {
  groupPackingItems, isPackingPlaceholder,
  packingCategoryOrder, packingProgress, packingViewItems,
  type PackingCategoryGroup, type PackingView,
} from '../../../../components/Packing/packingListModel'
import { usePackingBags } from '../../../../components/Packing/usePackingBags'
import { usePackingTemplates } from '../../../../components/Packing/usePackingTemplates'
import { usePackingCategoryAssignees, type CategoryAssignee } from '../../../../components/Packing/usePackingCategoryAssignees'
import { usePackingItemActions } from '../../../../components/Packing/usePackingItemActions'
import { usePackingCategorySharing } from '../../../../components/Packing/usePackingCategorySharing'
import MBagsSheet from './MBagsSheet'
import MPackItemSheet from './MPackItemSheet'
import MChecklistCheck from './MChecklistCheck'
import MPackingImportSheet from './MPackingImportSheet'
import MPackingCategorySharingSheet from './MPackingCategorySharingSheet'
import PackingPrintPreview from '../../../../components/Packing/PackingPrintPreview'
import { usePackingExport } from '../../../../components/Packing/usePackingExport'
import { packingBringerNames } from '../../../../components/Packing/packingBringers'

type ActionView = 'menu' | 'apply' | 'save' | 'export'

/**
 * Packing sub-tab, shaped like the desktop list: a progress card with one "..."
 * that opens every rarely used action in a sheet, the Shared | My list switch,
 * and the category cards. A row shows its box, its name and only what is set;
 * a tap on the name opens the item sheet with everything else, and a list's own
 * actions open from its "..." as a sheet too, so nothing unfolds inside the page.
 */
export default function MPackingListTab({ planner }: { planner: TripPlanner }) {
  const { t, toast, tripId, packingItems: items, tripActions } = planner
  const canEdit = planner.can('packing_edit', planner.trip)
  const isAdmin = useAuthStore(s => s.user?.role === 'admin')
  const currentUserId = useAuthStore(s => s.user?.id) ?? null
  // Bag-tracking is a global addon flag, NOT part of planner.enabledAddons (§6.4).
  const bagTrackingEnabled = useAddonStore(s => s.bagTracking)
  const tripMembers = planner.tripMembers

  const [view, setView] = useState<PackingView>('common')
  const [creatingCategory, setCreatingCategory] = useState(false)
  const packingExport = usePackingExport(tripId, view)
  const [hideDone, setHideDone] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [actionView, setActionView] = useState<ActionView>('menu')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [editingItemId, setEditingItemId] = useState<number | null>(null)
  const [showBagsSheet, setShowBagsSheet] = useState(false)
  const [showImportSheet, setShowImportSheet] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [menuCategory, setMenuCategory] = useState<string | null>(null)
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null)
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<{ name: string; items: PackingItem[] } | null>(null)

  const closeActions = () => {
    setActionsOpen(false)
    setActionView('menu')
  }
  const { bags, unassignedWeightGrams, serverWeightsFresh, createBag, updateBag, deleteBag, setBagMembers } =
    usePackingBags({ tripId, bagTrackingEnabled, t, toast })
  const { templates, applyTemplate, saveTemplateName, setSaveTemplateName, saveAsTemplate } =
    usePackingTemplates({ tripId, view, t, toast, onApplied: closeActions, onSaved: closeActions })
  const { categoryAssignees, setAssignees: setCategoryAssigneesFor } = usePackingCategoryAssignees({ tripId, t, toast })

  const defaultCategory = t('packing.defaultCategory')
  const viewItems = useMemo(() => packingViewItems(items, view), [items, view])
  const categoryOrder = useMemo(() => packingCategoryOrder(viewItems, defaultCategory), [viewItems, defaultCategory])
  const allGroups = useMemo(() => groupPackingItems(viewItems, 'all', defaultCategory), [viewItems, defaultCategory])
  const groups = allGroups.map(group => ({
    ...group,
    visibleItems: group.items.filter(item => !isPackingPlaceholder(item) && (!hideDone || !item.checked)),
  })).filter(group => !hideDone || group.visibleItems.length > 0 || group.items.every(isPackingPlaceholder))
  const progress = packingProgress(viewItems.filter(i => !isPackingPlaceholder(i)))
  const checkedCount = progress.checked

  const {
    addingCategory, setAddingCategory, newCategoryName, setNewCategoryName, addItemToCategory, deleteItem,
    renameCategoryReporting: renameCategory, deleteCategoryItems, clearChecked, addNewCategory,
  } = usePackingItemActions({
    tripId, items, view, currentUserId, categories: categoryOrder, defaultCategory,
    actions: tripActions, t, toast, placeholderFrom: 'items',
  })

  // A whole list to one sharing tier (#2961), the same hook as the desktop dialog.
  const categorySharing = usePackingCategorySharing({
    tripId, items, view, defaultCategory, currentUserId,
    setPackingItemSharing: tripActions.setPackingItemSharing, t, toast,
  })

  const toggleCategory = (cat: string) => setCollapsed(c => ({ ...c, [cat]: !c[cat] }))
  const setAllInCategory = async (catItems: PackingItem[], checked: boolean) => {
    try {
      for (const item of catItems.filter(item => !isPackingPlaceholder(item) && !!item.checked !== checked)) {
        await tripActions.togglePackingItem(tripId, item.id, checked)
      }
    } catch {
      toast.error(t('packing.toast.saveError'))
    }
  }

  const trueEmpty = items.length === 0
  const viewEmpty = viewItems.length === 0
  const menuGroup = allGroups.find(group => group.category === menuCategory)
  const run = (action: () => void) => () => { closeActions(); action() }
  const closeAddCategory = () => {
    if (creatingCategory) return
    setAddingCategory(false)
    setNewCategoryName('')
  }
  const submitCategory = async () => {
    if (!canEdit || !newCategoryName.trim() || creatingCategory) return
    setCreatingCategory(true)
    try {
      await addNewCategory()
    } finally {
      setCreatingCategory(false)
    }
  }

  return (
    <TabScroller wide="full">
      {(!trueEmpty || canEdit || bagTrackingEnabled) && (
      <div className="rounded-2xl border border-m-rowbr bg-m-sheetop p-2.5">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 gap-0.5 rounded-full bg-m-ic p-1 wide:max-w-[360px]">
            {(['common', 'personal'] as const).map(id => (
              <button key={id} type="button" aria-pressed={view === id} disabled={creatingCategory}
                onClick={() => {
                  if (view === id) return
                  setView(id)
                  closeAddCategory()
                }}
                className={`min-h-9 min-w-0 flex-1 rounded-full px-2 py-1 text-center text-caption font-semibold ${view === id ? 'bg-m-act text-m-actfg' : 'text-m-ink'}`}>
                {id === 'common' ? t('packing.viewCommon') : t('packing.viewPersonal')}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setActionsOpen(true)} aria-label={t('packing.actions')}
            aria-haspopup="dialog" className="grid size-11 flex-none place-items-center rounded-full bg-m-ic text-m-ink">
            <MoreHorizontal size={17} aria-hidden />
          </button>
        </div>
        {progress.total > 0 && (
        <div className="mx-1.5 mt-3 pb-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-caption font-semibold tabular-nums text-m-ink">
              {progress.pct === 100
                ? t('packing.allPacked')
                : t('packing.packedCount', { packed: progress.checked, total: progress.total })}
            </span>
            {(checkedCount > 0 || hideDone) && (
              <button type="button" onClick={() => setHideDone(value => !value)} aria-pressed={hideDone}
                className={`flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-caption font-medium ${hideDone ? 'bg-m-act text-m-actfg' : 'bg-m-ic text-m-muted'}`}>
                <EyeOff size={13} aria-hidden />{t('packing.hideDone')}
              </button>
            )}
          </div>
          <div className="mt-[7px] h-[5px] overflow-hidden rounded-full bg-m-ic">
            <div className="h-full rounded-full bg-m-act" style={{ width: `${progress.pct}%` }} />
          </div>
        </div>
        )}
      </div>
      )}

      <MSheet open={canEdit && addingCategory} onClose={closeAddCategory} form ariaLabel={t('packing.addCategory')}>
        <FormSheetHeader icon={ListPlus} title={t('packing.addCategory')} onClose={closeAddCategory}
          closeLabel={t('common.close')} />
        <FormSheetBody>
          <FormSheetSection>
            <form onSubmit={event => { event.preventDefault(); void submitCategory() }}>
              <label className="block space-y-1.5">
                <span className={FORM_LABEL_CLS}>{t('collections.listName')}</span>
                <input type="text" className={FIELD_CLS} value={newCategoryName}
                  onChange={event => setNewCategoryName(event.target.value)} enterKeyHint="done"
                  placeholder={t('packing.newCategoryPlaceholder')} required disabled={creatingCategory} />
              </label>
            </form>
          </FormSheetSection>
        </FormSheetBody>
        <FormSheetFooter onCancel={closeAddCategory} cancelLabel={t('common.cancel')} cancelDisabled={creatingCategory}
          onSubmit={() => void submitCategory()} submitLabel={t('common.create')}
          submitDisabled={creatingCategory || !newCategoryName.trim()} />
      </MSheet>

      {/* ── Categories + items ── */}
      {viewEmpty ? (
        <div className="flex min-h-[44dvh] flex-col items-center justify-center px-4 py-8 text-center">
          <MDancingTrek scene="packing" className="mb-2" />
          <p className="text-body font-medium text-m-muted">{t(view === 'personal' ? 'packing.personalEmptyHint' : 'packing.emptyTitle')}</p>
          {canEdit && (
            <button type="button" onClick={() => setAddingCategory(true)} aria-haspopup="dialog"
              className="mt-4 flex min-h-11 items-center gap-2 rounded-full bg-m-act px-4 text-body font-semibold text-m-actfg">
              <Plus size={17} aria-hidden />{t('packing.addCategory')}
            </button>
          )}
        </div>
      ) : groups.length === 0 ? (
        <div className="space-y-3 px-5 py-8 text-center text-body text-m-muted">
          <p>{t('packing.emptyFiltered')}</p>
          <button type="button" className="min-h-11 rounded-full border border-m-rowbr bg-m-sheetop px-4 text-body font-semibold text-m-ink"
            onClick={() => setHideDone(false)}>{t('packing.filterAll')}</button>
        </div>
      ) : (
        // Categories stand in columns on a wide window, as many as the page
        // holds, each card whole in its column like a masonry board.
        <div className="wide:mt-[10px] wide:columns-[300px] wide:gap-3">
          {groups.map(group => (
            <PackingCategoryCard
              key={group.category}
              group={group}
              visibleItems={group.visibleItems}
              categoryOrder={categoryOrder}
              open={!collapsed[group.category]}
              onToggle={() => toggleCategory(group.category)}
              canEdit={canEdit}
              planner={planner}
              currentUserId={currentUserId}
              assignees={categoryAssignees[group.category] || []}
              onOpenMenu={() => setMenuCategory(group.category)}
              onRename={newName => renameCategory(group.category, newName)}
              renameSignal={renamingCategory === group.category}
              onRenamed={() => setRenamingCategory(null)}
              onAddItem={name => addItemToCategory(group.category, name)}
              onEditItem={id => setEditingItemId(id)}
              onDeleteItem={deleteItem}
            />
          ))}
        </div>
      )}

      {/* ── The list's own actions, as a sheet ── */}
      <MSheet open={menuGroup != null} onClose={() => setMenuCategory(null)} ariaLabel={t('packing.categoryOptions')}>
        {menuGroup && (
          <CategoryMenu
            planner={planner}
            group={menuGroup}
            canEdit={canEdit}
            assignees={categoryAssignees[menuGroup.category] || []}
            tripMembers={tripMembers}
            onClose={() => setMenuCategory(null)}
            onRename={() => { setMenuCategory(null); setRenamingCategory(menuGroup.category) }}
            onSetAssignees={userIds => setCategoryAssigneesFor(menuGroup.category, userIds)}
            onCheckAll={() => { setMenuCategory(null); void setAllInCategory(menuGroup.items, true) }}
            onUncheckAll={() => { setMenuCategory(null); void setAllInCategory(menuGroup.items, false) }}
            onShare={() => { setMenuCategory(null); categorySharing.openFor(menuGroup.category) }}
            onDelete={() => {
              setMenuCategory(null)
              setDeleteCategoryTarget({ name: menuGroup.category, items: menuGroup.items })
            }}
          />
        )}
      </MSheet>

      {/* ── Everything else the list does, as one sheet ── */}
      <MSheet open={actionsOpen} onClose={closeActions} ariaLabel={t('packing.actions')}>
        <FormSheetHeader title={t(actionView === 'export' ? 'packing.export' : 'packing.title')}
          leading={actionView !== 'menu' && (
            <MIconBtn ariaLabel={t('common.back')} variant="neutral" size={40} onClick={() => setActionView('menu')}>
              <ChevronLeft size={17} className="rtl:rotate-180" aria-hidden />
            </MIconBtn>
          )}
          onClose={closeActions} closeLabel={t('common.close')} />
        <FormSheetBody>
          {actionView === 'menu' && (
            <>
              <ActionGroup>
                {canEdit && <ActionRow icon={ListPlus} label={t('packing.addCategory')} onClick={run(() => setAddingCategory(true))} />}
                {canEdit && templates.length > 0 && <ActionRow icon={LayoutTemplate} label={t('packing.applyTemplate')} onClick={() => setActionView('apply')} />}
                {canEdit && isAdmin && items.length > 0 && <ActionRow icon={SaveIcon} label={t('packing.saveAsTemplate')} onClick={() => setActionView('save')} />}
                {canEdit && <ActionRow icon={Download} label={t('packing.import')} onClick={run(() => setShowImportSheet(true))} />}
              </ActionGroup>
              <ActionGroup>
                {bagTrackingEnabled && <ActionRow icon={Briefcase} label={t('packing.bags')} onClick={run(() => setShowBagsSheet(true))} />}
                {packingExport.hasItems && (
                  <ActionRow icon={Download} label={t('packing.export')} onClick={() => setActionView('export')} />
                )}
                {canEdit && checkedCount > 0 && (
                  <ActionRow icon={Trash2} label={t('packing.clearChecked', { count: checkedCount })} danger onClick={run(() => setConfirmClear(true))} />
                )}
              </ActionGroup>
            </>
          )}
          {actionView === 'export' && (
            <ActionGroup>
              <ActionRow icon={Printer} label={t('packing.exportPrint')} onClick={run(() => void packingExport.openPrint())} />
              <ActionRow icon={FileText} label={t('packing.exportMarkdown')} onClick={run(() => packingExport.exportMarkdown())} />
              <ActionRow icon={FileSpreadsheet} label={t('packing.exportCsv')} onClick={run(() => void packingExport.exportCsv())} />
            </ActionGroup>
          )}
          {actionView === 'apply' && (
            <ActionGroup>
              {templates.map(tmpl => (
                <ActionRow key={tmpl.id} icon={Package} label={tmpl.name}
                  trailing={<span className="text-caption text-m-faint">{tmpl.item_count}</span>}
                  onClick={() => applyTemplate(tmpl.id)} />
              ))}
            </ActionGroup>
          )}
          {actionView === 'save' && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                ref={focusRevealedEditor}
                value={saveTemplateName}
                onChange={e => setSaveTemplateName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void saveAsTemplate() }}
                placeholder={t('packing.templateName')}
                className={`${FIELD_CLS} flex-1`}
              />
              <button
                type="button"
                onClick={saveAsTemplate}
                disabled={!saveTemplateName.trim()}
                aria-label={t('common.save')}
                className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-m-act text-m-actfg disabled:opacity-40"
              >
                <Check size={15} strokeWidth={2.4} />
              </button>
            </div>
          )}
        </FormSheetBody>
      </MSheet>

      <MBagsSheet
        planner={planner}
        open={showBagsSheet}
        onClose={() => setShowBagsSheet(false)}
        bags={bags}
        items={items}
        unassignedWeightGrams={unassignedWeightGrams}
        serverWeightsFresh={serverWeightsFresh}
        tripMembers={tripMembers}
        canEdit={canEdit}
        currentUserId={currentUserId}
        onCreateBag={createBag}
        onUpdateBag={updateBag}
        onDeleteBag={deleteBag}
        onSetBagMembers={setBagMembers}
      />

      <MPackItemSheet
        planner={planner}
        open={editingItemId != null}
        itemId={editingItemId}
        bagTrackingEnabled={bagTrackingEnabled}
        tripMembers={tripMembers}
        currentUserId={currentUserId}
        categories={categoryOrder}
        bags={bags}
        onCreateBag={createBag}
        onDelete={item => void deleteItem(item)}
        onClose={() => setEditingItemId(null)}
      />

      <MPackingImportSheet planner={planner} open={showImportSheet} onClose={() => setShowImportSheet(false)} />
      <MPackingCategorySharingSheet sharing={categorySharing} tripMembers={tripMembers} currentUserId={currentUserId} t={t} />
      <PackingPrintPreview html={packingExport.printHtml} title={packingExport.printTitle} onClose={packingExport.closePrint} />

      <MConfirmSheet
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={t('packing.clearChecked', { count: checkedCount })}
        message={t('packing.confirm.clearChecked', { count: checkedCount })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => { setConfirmClear(false); void clearChecked() }}
      />

      <MConfirmSheet
        open={deleteCategoryTarget != null}
        onClose={() => setDeleteCategoryTarget(null)}
        title={t('packing.menuDeleteCat')}
        message={deleteCategoryTarget
          ? t('packing.confirm.deleteCat', { name: deleteCategoryTarget.name, count: deleteCategoryTarget.items.length })
          : ''}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => {
          const target = deleteCategoryTarget
          setDeleteCategoryTarget(null)
          if (target) void deleteCategoryItems(target.items)
        }}
      />
    </TabScroller>
  )
}

function ActionGroup({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="mb-3 flex flex-col overflow-hidden rounded-[16px] bg-m-ic empty:hidden">{children}</div>
}

function ActionRow({ icon: Icon, label, onClick, danger = false, trailing }: Readonly<{
  icon: LucideIcon
  label: string
  onClick: () => void
  danger?: boolean
  trailing?: ReactNode
}>) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-[11px] border-b border-m-rowbr px-[14px] py-[12px] text-start text-body font-medium last:border-b-0 ${
        danger ? 'text-[color:var(--m-st-danger)]' : 'text-m-ink'
      }`}
    >
      <Icon size={16} strokeWidth={2} className="flex-none" />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {trailing}
    </button>
  )
}

// ── A list's own menu ───────────────────────────────────────────────────

function CategoryMenu({
  planner, group, canEdit, assignees, tripMembers, onClose, onRename, onSetAssignees, onCheckAll, onUncheckAll, onShare, onDelete,
}: Readonly<{
  planner: TripPlanner
  group: PackingCategoryGroup
  canEdit: boolean
  assignees: CategoryAssignee[]
  tripMembers: TripMember[]
  onClose: () => void
  onRename: () => void
  onSetAssignees: (userIds: number[]) => void
  onCheckAll: () => void
  onUncheckAll: () => void
  onShare: () => void
  onDelete: () => void
}>) {
  const { t } = planner
  const toggleAssignee = (userId: number) => {
    const assigned = assignees.some(a => a.user_id === userId)
    onSetAssignees(assigned ? assignees.filter(a => a.user_id !== userId).map(a => a.user_id) : [...assignees.map(a => a.user_id), userId])
  }
  return (
    <>
      <FormSheetHeader title={group.category} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody>
        <ActionGroup>
          {canEdit && <ActionRow icon={Pencil} label={t('packing.menuRename')} onClick={onRename} />}
          {canEdit && group.items.some(item => !isPackingPlaceholder(item)) && (
            <>
              <ActionRow icon={CheckCheck} label={t('packing.menuCheckAll')} onClick={onCheckAll} />
              <ActionRow icon={RotateCcw} label={t('packing.menuUncheckAll')} onClick={onUncheckAll} />
            </>
          )}
          {canEdit && <ActionRow icon={Share2} label={t('packing.menuShareCat')} onClick={onShare} />}
        </ActionGroup>
        {canEdit && (
          <>
            <div className="mb-[6px] ps-1 text-caption font-semibold text-m-muted">{t('packing.assignMembers')}</div>
            <ActionGroup>
              {tripMembers.length === 0
                ? <div className="px-[14px] py-[12px] text-caption text-m-faint">{t('packing.noMembers')}</div>
                : tripMembers.map(m => (
                  <ActionRow key={m.id} icon={UserRound} label={m.username}
                    trailing={assignees.some(a => a.user_id === m.id) ? <Check size={15} strokeWidth={2.4} /> : undefined}
                    onClick={() => toggleAssignee(m.id)} />
                ))}
            </ActionGroup>
            <ActionGroup>
              <ActionRow icon={Trash2} label={t('packing.menuDeleteCat')} danger onClick={onDelete} />
            </ActionGroup>
          </>
        )}
      </FormSheetBody>
    </>
  )
}

// ── Category card ───────────────────────────────────────────────────────

function PackingCategoryCard({
  group, visibleItems, categoryOrder, open, onToggle, canEdit, planner, currentUserId, assignees,
  onOpenMenu, onRename, renameSignal, onRenamed, onAddItem, onEditItem, onDeleteItem,
}: Readonly<{
  group: PackingCategoryGroup
  visibleItems: PackingItem[]
  categoryOrder: string[]
  open: boolean
  onToggle: () => void
  canEdit: boolean
  planner: TripPlanner
  currentUserId: number | null
  assignees: CategoryAssignee[]
  onOpenMenu: () => void
  onRename: (newName: string) => void
  /** Rename was picked in the list's menu: the name turns into a field in place. */
  renameSignal: boolean
  onRenamed: () => void
  onAddItem: (name: string) => Promise<boolean>
  onEditItem: (itemId: number) => void
  onDeleteItem: (item: PackingItem) => Promise<void>
}>) {
  const { t } = planner
  const [renameDraft, setRenameDraft] = useState<string | null>(null)
  const [addingItem, setAddingItem] = useState(false)
  const [newItemName, setNewItemName] = useState('')
  const [savingItem, setSavingItem] = useState(false)
  const renaming = renameDraft !== null || renameSignal

  const dot = katColor(group.category, categoryOrder)
  const progress = packingProgress(group.items.filter(i => !isPackingPlaceholder(i)))

  const commitRename = () => {
    const trimmed = (renameDraft ?? group.category).trim()
    if (trimmed && trimmed !== group.category) onRename(trimmed)
    setRenameDraft(null)
    onRenamed()
  }
  const submitAddItem = async () => {
    const trimmed = newItemName.trim()
    if (!trimmed || savingItem) return
    setSavingItem(true)
    if (await onAddItem(trimmed)) setNewItemName('')
    setSavingItem(false)
  }

  return (
    <div className="mt-[10px] overflow-hidden rounded-2xl border border-m-rowbr bg-m-sheetop wide:mb-[10px] wide:mt-0 wide:inline-block wide:w-full wide:break-inside-avoid wide:align-top">
      <div className="flex w-full items-center gap-[8px] bg-m-ic py-[7px] pe-[8px] ps-[13px]">
        <span className="h-[9px] w-[9px] flex-none rounded-full" style={{ background: dot }} />
        {renaming ? (
          <input
            type="text"
            ref={focusRevealedEditor}
            value={renameDraft ?? group.category}
            onChange={e => setRenameDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={e => {
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') { setRenameDraft(null); onRenamed() }
            }}
            aria-label={t('packing.menuRename')}
            className="min-w-0 flex-1 border-b border-m-rowbr bg-transparent text-body font-bold text-m-ink outline-none"
          />
        ) : (
          <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-[8px] text-start">
            <span dir="auto" className="min-w-0 truncate text-body font-bold text-m-ink">{group.category}</span>
            {assignees.length > 0 && (
              <span className="flex flex-none" aria-label={assignees.map(a => a.username).join(', ')}>
                {assignees.slice(0, 3).map(a => (
                  <span key={a.user_id} aria-hidden className="-ms-1 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-m-sheetop bg-m-act text-[0.5625rem] font-bold uppercase text-m-actfg first:ms-0">
                    {a.username[0]}
                  </span>
                ))}
              </span>
            )}
            <span className="ms-auto flex-none whitespace-nowrap rounded-full bg-m-sheetop px-2 py-[2px] text-caption font-semibold tabular-nums text-m-muted">
              {progress.checked}/{progress.total}
            </span>
            {open ? <ChevronUp size={14} strokeWidth={2} className="flex-none text-m-muted" /> : <ChevronDown size={14} strokeWidth={2} className="flex-none text-m-muted" />}
          </button>
        )}
        {canEdit && <button
          type="button"
          onClick={onOpenMenu}
          aria-label={t('packing.categoryOptions')}
          aria-haspopup="dialog"
          className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-m-muted"
        >
          <MoreHorizontal size={16} strokeWidth={2} />
        </button>}
      </div>

      {open && (
        <div className="px-[13px] pb-[8px]">
          {visibleItems.map(item => (
            <PackingItemRow
              key={item.id}
              item={item}
              planner={planner}
              currentUserId={currentUserId}
              canEdit={canEdit}
              onEdit={() => onEditItem(item.id)}
              onDelete={() => onDeleteItem(item)}
            />
          ))}

          {/* Like the desktop: the add row turns into the field in place, no frame. */}
          {canEdit && (addingItem ? (
            <div className="mt-[6px] flex items-center gap-[10px] rounded-[12px] bg-m-ic py-[5px] pe-[6px] ps-[11px]">
              <span aria-hidden className="h-[22px] w-[22px] flex-none rounded-[7px] border-[1.5px] border-[color:var(--m-checkbr)]" />
              <input
                type="text"
                ref={focusRevealedEditor}
                value={newItemName}
                disabled={savingItem}
                onChange={e => setNewItemName(e.target.value)}
                onBlur={() => { if (!newItemName.trim()) { setAddingItem(false); setNewItemName('') } }}
                onKeyDown={e => {
                  if (e.key === 'Enter') void submitAddItem()
                  if (e.key === 'Escape' && !savingItem) { setAddingItem(false); setNewItemName('') }
                }}
                placeholder={t('packing.addItemPlaceholder')}
                aria-label={t('packing.addItemPlaceholder')}
                className="min-w-0 flex-1 bg-transparent py-[5px] text-body text-m-ink outline-none placeholder:text-m-faint"
              />
              <button
                type="button"
                onClick={() => { void submitAddItem() }}
                disabled={!newItemName.trim() || savingItem}
                aria-label={t('common.add')}
                className={`flex h-7 w-7 flex-none items-center justify-center rounded-full ${newItemName.trim() ? 'bg-m-act text-m-actfg' : 'text-m-faint'}`}
              >
                <Plus size={14} strokeWidth={2.4} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingItem(true)}
              className="mt-[6px] flex w-full items-center gap-[10px] rounded-[12px] bg-m-ic px-[11px] py-[9px] text-start text-body font-medium text-m-faint"
            >
              <span aria-hidden className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[7px] border-[1.5px] border-dashed border-current">
                <Plus size={12} strokeWidth={2.4} />
              </span>
              {t('packing.addItem')}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Item row ────────────────────────────────────────────────────────────

function PackingItemRow({ item, planner, currentUserId, canEdit, onEdit, onDelete }: Readonly<{
  item: PackingItem
  planner: TripPlanner
  currentUserId: number | null
  canEdit: boolean
  onEdit: () => void
  onDelete: () => void
}>) {
  const { t, tripId, tripActions } = planner

  // Sharing badges (#858) mirror the desktop row: is_private + ownership split
  // the three states, so exactly one (or none) ever applies.
  const recipients = item.recipients || []
  const contributors = item.contributors || []
  const badgeSharedToMe = !!item.is_private && item.owner_id != null && item.owner_id !== currentUserId
  const badgeSharedByMe = !!item.is_private && item.owner_id === currentUserId && recipients.length > 0
  const bringerName = !item.is_private ? (item.owner_username || contributors[0]?.username || null) : null
  const bringerId = item.owner_username ? item.owner_id : contributors[0]?.user_id
  const me = useAuthStore(s => s.user)
  const bringerMember = planner.tripMembers.find(m => m.id === bringerId)
  const bringerAvatarUrl = bringerMember?.avatar_url ?? (bringerId === me?.id ? me?.avatar_url ?? null : null)
  const moreBringers = item.owner_username ? contributors.length : Math.max(0, contributors.length - 1)

  const toggle = () => {
    selectionHaptic()
    void tripActions.togglePackingItem(tripId, item.id, !item.checked)
      .catch(() => planner.toast.error(t('packing.toast.saveError')))
  }
  // Multi-piece items count their pieces into the bag (#2296).
  const quantity = item.quantity || 1
  const packed = packedOf(item)
  const partlyPacked = !item.checked && packed > 0

  // A swipe does what the item sheet does: tick it off, or edit and delete it.
  const swipeTrailing: SwipeAction[] = canEdit
    ? [
        { label: t('common.delete'), icon: Trash2, tone: 'danger', onAction: onDelete },
        { label: t('common.edit'), icon: Pencil, tone: 'neutral', onAction: onEdit },
      ]
    : []
  const swipeLeading: SwipeAction | undefined = !canEdit
    ? undefined
    : item.checked
      ? { label: t('packing.filterOpen'), icon: RotateCcw, tone: 'neutral', onAction: () => void toggle() }
      : { label: t('packing.filterDone'), icon: Check, tone: 'accent', onAction: () => void toggle() }

  return (
    <MSwipeRow
      leading={swipeLeading}
      trailing={swipeTrailing}
      surface="bg-m-sheetop"
      inset={4}
      className="border-t border-m-rowbr first:border-t-0"
    >
      <div className="-ms-1 flex items-start gap-0.5">
        <MChecklistCheck label={item.name} checked={!!item.checked} partial={partlyPacked} disabled={!canEdit}
          onToggle={() => { void toggle() }} />

        {/* The rest of the row opens the item sheet: everything about it lives there. */}
        <button type="button" onClick={onEdit} aria-haspopup="dialog" aria-label={`${item.name}, ${t('packing.editItem')}`}
          className="flex min-h-11 min-w-0 flex-1 items-start gap-2 rounded-xl py-2.5 text-start outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-m-act">
          <span dir="auto" className={`min-w-0 flex-1 line-clamp-2 [overflow-wrap:anywhere] text-body font-medium ${item.checked ? 'text-m-muted line-through' : 'text-m-ink'}`}>
            {item.name}
          </span>

          {partlyPacked && <span className="flex-none text-caption font-semibold tabular-nums text-m-muted">{packed}/{quantity}</span>}
          {!partlyPacked && quantity > 1 && <span className="flex-none text-caption font-medium tabular-nums text-m-faint">×{quantity}</span>}

          {badgeSharedToMe && (
            <span
              className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-m-ic text-m-muted"
              aria-label={t('packing.takenCareOf', { name: item.owner_username || '' })}
            >
              <HandHelping size={11} strokeWidth={2.2} />
            </span>
          )}
          {!badgeSharedToMe && badgeSharedByMe && (
            <span
              className="flex flex-none items-center gap-[2px] rounded-full bg-m-ic px-[6px] py-[3px] text-caption font-bold text-m-muted"
              aria-label={t('packing.sharedWithCount', { count: recipients.length })}
            >
              <UserRound size={10} strokeWidth={2.2} />
              {recipients.length}
            </span>
          )}
          {!badgeSharedToMe && !badgeSharedByMe && bringerName && (
            <span className="flex flex-none items-center gap-[3px]" aria-label={t('packing.broughtBy', { name: packingBringerNames(item) })}>
              {bringerAvatarUrl
                ? <img src={bringerAvatarUrl} alt="" className="h-5 w-5 flex-none rounded-full object-cover" />
                : <span aria-hidden className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-m-ic text-[0.5625rem] font-bold text-m-muted">{bringerName[0]?.toUpperCase()}</span>}
              {moreBringers > 0 && <span aria-hidden className="text-caption font-bold text-m-faint">+{moreBringers}</span>}
            </span>
          )}
        </button>
      </div>
    </MSwipeRow>
  )
}

