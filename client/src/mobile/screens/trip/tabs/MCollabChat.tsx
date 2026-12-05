import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { ArrowUp, ChevronUp, ImagePlus, Loader2, MessageCircle, MoreHorizontal, Reply, Trash2, X } from 'lucide-react'
import MDancingTrek from '../../../components/MDancingTrek'
import MIconBtn from '../../../components/MIconBtn'
import MSheet from '../../../components/MSheet'
import { edgeFadeClass, useEdgeFade } from '../../../components/useEdgeFade'
import CollabAssistantBadge from '../../../../components/Collab/CollabAssistantBadge'
import { useCollabChatData } from '../../../../components/Collab/useCollabChatData'
import { useAuthStore } from '../../../../store/authStore'
import { useKeyboardInset } from '../../../../hooks/useKeyboardInset'
import MImageViewer from '../../../components/MImageViewer'
import { useTranslation } from '../../../../i18n'
import type { TripPlanner } from '../MTripShell'
import { pressHaptic } from '../../../../native/haptics'
import { FormSheetHeader } from '../sheets/PlSheetChrome'
import { SHEET_SECONDARY } from '../sheets/MTripSheetUi'
import {
  OTHER_BUBBLE_RADIUS,
  OWN_BUBBLE_RADIUS,
  QUICK_REACTIONS,
  formatChatClockTime,
  formatChatDateSeparator,
  isEmojiOnlyText,
  isFromAssistant,
  isSameSender,
  shouldShowChatDateSeparator,
  type ChatMessage,
} from '../../../../components/Collab/collabModel'

const LONG_PRESS_MS = 500
const DOUBLE_TAP_MS = 300
const MOVE_CANCEL_PX = 10

interface MCollabChatProps {
  planner: TripPlanner
}

/**
 * Trip-tab Collab / Chat. Messages, the WebSocket listener and the draft come
 * from useCollabChatData, the hook the desktop panel's useCollabChat.ts reads
 * too (10-tab-databindings.md §8.2: chat never touches `planner.tripActions`);
 * this tab provides the mobile message actions and composer.
 *
 * Layout deviates from the other tabs on purpose (spec 03 §6.1): its own
 * flex-column, not TabScroller, so the composer can sit flush above the dock.
 */
export default function MCollabChat({ planner }: MCollabChatProps) {
  const { t, tripId, toast } = planner
  const { locale } = useTranslation()
  const { user } = useAuthStore()
  const canEdit = planner.can('collab_edit', planner.trip)
  const is12h = planner.settings.time_format === '12h'
  const currentUserId = user?.id ?? null

  const {
    messages, loading, loadError, retryLoad, hasMore, loadingMore, text, replyTo, setReplyTo, sending, images,
    scrollRef, textareaRef, isAtBottom, scrollToBottom, checkAtBottom, handleLoadMore, handleTextChange, addImageFiles, handleSend,
    deleteMessage, reactToMessage,
  } = useCollabChatData({ tripId, t, toast, toastLoadMoreErrors: true, canSend: canEdit })
  // The trip shell is a fixed layer the app's keyboard does not shrink, so the
  // composer is lifted by the keyboard itself; reading the latest message, the
  // list follows it up.
  const keyboard = useKeyboardInset()
  useEffect(() => {
    if (keyboard > 0 && isAtBottom.current) scrollToBottom()
  }, [keyboard, isAtBottom, scrollToBottom])
  const [actionMessageId, setActionMessageId] = useState<number | null>(null)
  const actionMessage = canEdit ? messages.find(msg => msg.id === actionMessageId && !msg._deleted) : undefined
  const [viewing, setViewing] = useState<{ src: string; alt: string } | null>(null)
  const [list, setList] = useState<HTMLDivElement | null>(null)
  const listFade = useEdgeFade(list, 'y')
  const imageInputRef = useRef<HTMLInputElement>(null)

  const handleDelete = useCallback(async (msgId: number) => {
    setActionMessageId(null)
    await deleteMessage(msgId)
  }, [deleteMessage])

  const handleReact = useCallback(async (msgId: number, emoji: string) => {
    setActionMessageId(null)
    await reactToMessage(msgId, emoji)
  }, [reactToMessage])

  const openReply = (msg: ChatMessage) => {
    setActionMessageId(null)
    setReplyTo(msg)
    textareaRef.current?.focus()
  }

  const openActions = (msg: ChatMessage) => {
    textareaRef.current?.blur()
    setActionMessageId(msg.id)
  }

  return (
    <div
      className="flex h-full flex-col px-4 pb-[var(--bottom-nav-h,84px)] pt-[calc(var(--m-safe-top,12px)+58px)] wide:mx-auto wide:w-full wide:max-w-[808px] wide:px-6 wide:pb-[calc(var(--bottom-nav-h,0px)+12px)]"
      style={keyboard > 0 ? { paddingBottom: keyboard + 8 } : undefined}
    >
      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 size={22} strokeWidth={2} className="animate-spin text-m-faint" />
        </div>
      ) : loadError && messages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 text-center">
          <p role="status" className="text-control text-m-muted">{t('common.errorPanelTitle')}</p>
          <button type="button" className={SHEET_SECONDARY} onClick={retryLoad}>{t('common.errorRetry')}</button>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-8 py-10 text-center">
          <MDancingTrek scene="chat" className="mb-2" />
          <p className="font-geist text-[0.8125rem] font-medium text-m-muted">{t('collab.chat.empty')}</p>
        </div>
      ) : (
        // The list ends under the floating controls, and a message scrolled past that
        // edge fades out there instead of being cut through a line of its text or
        // left as a sliver of a bubble under the controls.
        <div
          ref={el => { scrollRef.current = el; setList(el) }}
          onScroll={checkAtBottom}
          className={`mt-3 min-h-0 flex-1 overflow-y-auto [--m-fade-reach-y:32px] ${edgeFadeClass(listFade, 'y')}`}
        >
          {hasMore && (
            <div className="flex justify-center pb-[10px]">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className={`${SHEET_SECONDARY} text-m-muted`}
              >
                {loadingMore ? <Loader2 size={13} strokeWidth={2.2} className="animate-spin" /> : <ChevronUp size={13} strokeWidth={2.2} />}
                {t('collab.chat.loadMore')}
              </button>
            </div>
          )}

          {messages.map((msg, idx) => {
            const prevMsg = messages[idx - 1]
            const nextMsg = messages[idx + 1]
            const isNewGroup = !isSameSender(msg, prevMsg) || shouldShowChatDateSeparator(msg, prevMsg)
            const isLastInGroup = !nextMsg || !isSameSender(msg, nextMsg) || shouldShowChatDateSeparator(nextMsg, msg)
            const own = currentUserId != null && String(msg.user_id) === String(currentUserId)

            return (
              <div key={msg.id}>
                {shouldShowChatDateSeparator(msg, prevMsg) && (
                  <div className="flex justify-center pb-[6px] pt-[14px]">
                    <span className="rounded-full bg-[color:var(--m-ic)] px-3 py-1 font-geist text-[0.625rem] font-bold uppercase tracking-[.03em] text-m-faint">
                      {formatChatDateSeparator(msg.created_at, t, locale)}
                    </span>
                  </div>
                )}
                {msg._deleted ? (
                  <div className="flex justify-center py-1">
                    <span className="flex flex-wrap justify-center gap-x-2 text-caption text-m-muted">
                      <span>{msg.username} {t('collab.chat.deletedMessage')}</span>
                      <span>{formatChatClockTime(msg.created_at, is12h)}</span>
                    </span>
                  </div>
                ) : (
                  <ChatBubbleRow
                    msg={msg}
                    own={own}
                    showHeader={!own && isNewGroup}
                    isLastInGroup={isLastInGroup}
                    marginTop={isNewGroup ? 10 : 2}
                    is12h={is12h}
                    canEdit={canEdit}
                    t={t}
                    onOpenActions={() => openActions(msg)}
                    onReactBadgeTap={emoji => canEdit && handleReact(msg.id, emoji)}
                    onOpenImage={setViewing}
                  />
                )}
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-[10px] flex flex-none flex-col gap-2">
        {replyTo && (
          <div className="flex items-center gap-2.5 rounded-xl border-s-2 border-m-act bg-m-ic px-3 py-1.5">
            <Reply size={15} strokeWidth={2} className="flex-none text-m-muted" aria-hidden />
            <div className="min-w-0 flex-1 text-caption text-m-muted">
              <bdi className="block truncate font-semibold text-m-ink">{replyTo.username}</bdi>
              <bdi className="block truncate">{replyTo.text || t('collab.chat.attachedImage')}</bdi>
            </div>
            <MIconBtn variant="neutral" size={36} ariaLabel={t('common.close')} onClick={() => setReplyTo(null)}>
              <X size={15} aria-hidden />
            </MIconBtn>
          </div>
        )}

        {canEdit ? (
          <>
            {images.previews.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {images.previews.map((url, i) => (
                  <div key={url} className="relative size-16 flex-none">
                    <img src={url} alt="" className="size-full rounded-xl object-cover" />
                    <MIconBtn variant="neutral" size={30} ariaLabel={t('places.removeImage')} onClick={() => images.remove(i)} className="!absolute end-0.5 top-0.5">
                      <X size={14} aria-hidden />
                    </MIconBtn>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
            <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" multiple hidden onChange={e => { if (e.target.files) addImageFiles(e.target.files); e.currentTarget.value = '' }} />
            <MIconBtn variant="neutral" size={44} ariaLabel={t('collab.chat.attachImages')} onClick={() => imageInputRef.current?.click()}>
              <ImagePlus size={18} strokeWidth={2.2} aria-hidden />
            </MIconBtn>
            <textarea
              ref={textareaRef}
              dir="auto"
              rows={1}
              value={text}
              onChange={handleTextChange}
              onPaste={e => { if (e.clipboardData.files.length) addImageFiles(e.clipboardData.files) }}
              placeholder={t('collab.chat.placeholder')}
              aria-label={t('collab.chat.placeholder')}
              maxLength={5000}
              className="min-h-11 max-h-[100px] min-w-0 flex-1 resize-none rounded-2xl border border-m-rowbr bg-m-sheetop px-3 py-2.5 text-body leading-snug text-m-ink outline-none placeholder:text-m-muted focus-visible:border-m-act"
            />
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={handleSend}
              disabled={(!text.trim() && !images.files.length) || sending}
              aria-label={t('collab.chat.send')}
              className="m-round-control flex size-11 flex-none items-center justify-center rounded-full bg-m-act text-m-actfg disabled:opacity-40"
            >
              {sending ? <Loader2 size={17} className="motion-safe:animate-spin" aria-hidden /> : <ArrowUp size={18} strokeWidth={2.4} aria-hidden />}
            </button>
          </div>
          </>
        ) : (
          <div className="rounded-xl bg-m-ic px-3 py-2.5 text-center text-caption text-m-muted">
            {t('collab.chat.readOnly')}
          </div>
        )}
      </div>

      {viewing && <MImageViewer src={viewing.src} alt={viewing.alt} onClose={() => setViewing(null)} />}
      {actionMessage && (
        <MessageActionsSheet
          message={actionMessage}
          currentUserId={currentUserId}
          t={t}
          onReact={emoji => handleReact(actionMessage.id, emoji)}
          onReply={() => openReply(actionMessage)}
          onDelete={() => handleDelete(actionMessage.id)}
          onClose={() => setActionMessageId(null)}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function ChatBubbleRow({ msg, own, showHeader, isLastInGroup, marginTop, is12h, canEdit, t, onOpenActions, onReactBadgeTap, onOpenImage }: {
  msg: ChatMessage
  own: boolean
  showHeader: boolean
  isLastInGroup: boolean
  marginTop: number
  is12h: boolean
  canEdit: boolean
  t: TripPlanner['t']
  onOpenActions: () => void
  onReactBadgeTap: (emoji: string) => void
  onOpenImage: (image: { src: string; alt: string }) => void
}) {
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const firedRef = useRef(false)
  const movedRef = useRef(false)
  const startRef = useRef({ x: 0, y: 0 })
  const lastTapRef = useRef(0)
  const bodyId = useId()

  const clearPress = useCallback(() => {
    if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null }
  }, [])
  useEffect(() => clearPress, [clearPress])

  const onPointerDown = (e: React.PointerEvent) => {
    if (!canEdit || e.button > 0 || (e.pointerType && !e.isPrimary)) return
    clearPress()
    firedRef.current = false
    movedRef.current = false
    startRef.current = { x: e.clientX, y: e.clientY }
    pressTimer.current = setTimeout(() => {
      firedRef.current = true
      pressHaptic()
      onOpenActions()
    }, LONG_PRESS_MS)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pressTimer.current) return
    const dx = e.clientX - startRef.current.x
    const dy = e.clientY - startRef.current.y
    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
      movedRef.current = true
      lastTapRef.current = 0
      clearPress()
    }
  }
  const onPointerUp = () => {
    if (!canEdit) return
    const wasLongPress = firedRef.current
    clearPress()
    if (wasLongPress || movedRef.current) return
    const now = Date.now()
    if (now - lastTapRef.current < DOUBLE_TAP_MS) {
      lastTapRef.current = 0
      onOpenActions()
    } else {
      lastTapRef.current = now
    }
  }
  const onPointerCancel = () => {
    movedRef.current = true
    lastTapRef.current = 0
    clearPress()
  }

  const bigEmoji = isEmojiOnlyText(msg.text)
  // A reply to a since-deleted message keeps reply_to but loses the quoted
  // text — no quote box then instead of an empty one.
  const hasReply = !!msg.reply_text
  const initial = (msg.username || '?')[0]?.toUpperCase() || '?'
  const hasBubble = bigEmoji || hasReply || !!msg.text?.trim()
  const Bubble = canEdit ? 'button' : 'div'
  const showActions = canEdit && (isLastInGroup || !hasBubble)

  const renderMessageBubble = () => (
    <>
      {hasBubble && <Bubble
        type={canEdit ? 'button' : undefined}
        aria-label={canEdit ? t('collab.chat.messageOptions') : undefined}
        aria-describedby={canEdit ? bodyId : undefined}
        aria-haspopup={canEdit ? 'dialog' : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={canEdit ? event => {
          if (event.detail === 0 || (!firedRef.current && !movedRef.current)) onOpenActions()
        } : undefined}
        className="max-w-full rounded-2xl text-start"
      >
        {bigEmoji ? (
          <span id={bodyId} className="block py-0.5 text-[2.5rem] leading-tight">{msg.text}</span>
        ) : (
          <span
            className={`block px-3 py-2 text-control leading-snug ${
              own ? 'bg-m-act text-m-actfg' : 'border border-m-rowbr bg-m-sheetop text-m-ink'
            }`}
            style={own ? OWN_BUBBLE_RADIUS : OTHER_BUBBLE_RADIUS}
          >
            {hasReply && (
              <span className={`mb-1 block rounded-lg px-2.5 py-1.5 ${own ? 'bg-[color:color-mix(in_srgb,var(--m-actfg)_15%,transparent)]' : 'bg-m-ic'}`}>
                <bdi className="block text-caption font-semibold opacity-80">{msg.reply_username}</bdi>
                <bdi dir="auto" className="line-clamp-2 text-caption opacity-90">{msg.reply_text}</bdi>
              </span>
            )}
            <span id={bodyId} dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{msg.text}</span>
          </span>
        )}
      </Bubble>}
    </>
  )

  const renderMessageActions = () => (
    (isLastInGroup || showActions) && (
          <div className="flex items-center gap-1 px-1 text-caption text-m-muted">
            {isLastInGroup && <time dateTime={msg.created_at}>{formatChatClockTime(msg.created_at, is12h)}</time>}
            {showActions && (
              <button type="button" aria-label={t('files.menu')} aria-haspopup="dialog" onClick={onOpenActions}
                className="grid size-8 place-items-center rounded-full text-m-muted active:bg-m-ic">
                <MoreHorizontal size={16} aria-hidden />
              </button>
            )}
          </div>
        )
  )

  return (
    <div
      className={`flex gap-2 ${own ? 'flex-row-reverse' : 'flex-row'}`}
      style={{ marginTop }}
    >
      {!own && (
        <div className="w-7 flex-none self-end">
          {showHeader && (
            msg.avatar_url ? (
              <img src={msg.avatar_url} alt="" className="h-7 w-7 rounded-full object-cover" />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--m-ic)] font-geist text-[0.6875rem] font-bold text-m-muted">
                {initial}
              </div>
            )
          )}
        </div>
      )}

      <div className={`flex min-w-0 max-w-[83%] flex-col ${own ? 'items-end' : 'items-start'}`}>
        {showHeader && (
          <span className="mb-0.5 ps-1 text-caption font-medium text-m-muted">{msg.username}</span>
        )}
        {isFromAssistant(msg) && (
          <span className="mb-[2px] ps-1">
            <CollabAssistantBadge name={msg.username} phone />
          </span>
        )}

        {renderMessageBubble()}
        {/* Below the bubble rather than in it: the bubble is the long-press target,
            and an image is tapped to be seen large (MImageViewer). */}
        <ChatImages
          attachments={msg.attachments}
          t={t}
          press={{ onPointerDown, onPointerMove, onPointerCancel, clearPress, fired: firedRef }}
          onOpen={onOpenImage}
        />

        {msg.reactions.length > 0 && (
          <div className="mt-[-4px] flex flex-wrap gap-[3px] px-1">
            {msg.reactions.map(r => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onReactBadgeTap(r.emoji)}
                className="inline-flex items-center gap-1 rounded-full border border-[color:var(--m-rowbr)] bg-m-card px-[7px] py-[2px] text-[0.75rem]"
              >
                <span>{r.emoji}</span>
                {r.count > 1 && <span className="font-geist text-[0.625rem] font-bold text-m-muted">{r.count}</span>}
              </button>
            ))}
          </div>
        )}

        {renderMessageActions()}
      </div>
    </div>
  )
}

/** A message's pictures, each opened large on a tap; a long press opens the message's actions, as on the bubble. */
function ChatImages({ attachments, t, press, onOpen }: {
  attachments: ChatMessage['attachments']
  t: TripPlanner['t']
  press: {
    onPointerDown: (e: React.PointerEvent) => void
    onPointerMove: (e: React.PointerEvent) => void
    onPointerCancel: () => void
    clearPress: () => void
    fired: React.RefObject<boolean>
  }
  onOpen: (image: { src: string; alt: string }) => void
}) {
  if (!attachments?.length) return null
  return (
    <>
      {attachments.map(att => {
        const alt = att.original_name || t('collab.chat.attachedImage')
        return (
          <button
            key={att.id}
            type="button"
            onPointerDown={press.onPointerDown}
            onPointerMove={press.onPointerMove}
            onPointerUp={press.clearPress}
            onPointerCancel={press.onPointerCancel}
            onClick={() => {
              if (!press.fired.current) onOpen({ src: att.url, alt })
            }}
            aria-label={alt}
            className="mt-1 block w-full max-w-[260px] overflow-hidden rounded-[12px]"
          >
            <img src={att.url} alt="" className="max-h-52 w-full object-cover" />
          </button>
        )
      })}
    </>
  )
}

function MessageActionsSheet({ message, currentUserId, t, onReact, onReply, onDelete, onClose }: {
  message: ChatMessage
  currentUserId: number | null
  t: TripPlanner['t']
  onReact: (emoji: string) => void
  onReply: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const title = t('collab.chat.messageOptions')
  const canDeleteOwn = currentUserId != null && String(message.user_id) === String(currentUserId)

  return (
    <MSheet open onClose={onClose} variant="bottom" wideWidth="compact" ariaLabel={title}>
      <FormSheetHeader icon={MessageCircle} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-[18px] pb-4">
        <div className="rounded-xl bg-m-ic px-3 py-2 text-caption text-m-muted">
          <bdi className="block truncate font-semibold text-m-ink">{message.username}</bdi>
          <bdi className="line-clamp-2 [overflow-wrap:anywhere]">{message.text || t('collab.chat.attachedImage')}</bdi>
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-m-ic p-1.5">
          {QUICK_REACTIONS.map(emoji => {
            const selected = currentUserId != null && !!message.reactions.find(reaction =>
              reaction.emoji === emoji && reaction.users.some(user => String(user.user_id) === String(currentUserId)))
            return (
              <button key={emoji} type="button" onClick={() => onReact(emoji)} aria-label={emoji} aria-pressed={selected}
                className={`grid h-11 min-w-0 place-items-center rounded-lg border text-subtitle active:bg-m-rowbr ${selected ? 'border-m-act bg-m-sheetop' : 'border-transparent'}`}>
                {emoji}
              </button>
            )
          })}
        </div>
        <div className="divide-y divide-m-rowbr rounded-xl bg-m-ic px-3">
          <button type="button" onClick={onReply}
            className="flex min-h-11 w-full items-center gap-2.5 text-start text-control font-semibold">
            <Reply size={16} aria-hidden /> {t('collab.chat.reply')}
          </button>
          {canDeleteOwn && (
            <button type="button" onClick={onDelete}
              className="flex min-h-11 w-full items-center gap-2.5 text-start text-control font-semibold text-[color:var(--m-st-danger)]">
              <Trash2 size={16} aria-hidden /> {t('common.delete')}
            </button>
          )}
        </div>
      </div>
    </MSheet>
  )
}
