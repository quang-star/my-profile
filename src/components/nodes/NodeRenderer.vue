<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, useTemplateRef, watch, type CSSProperties } from 'vue'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Columns2, CornerUpLeft, ExternalLink, GripVertical,
  Pencil, Rows2, Settings2, Star, Trash2,
} from '@lucide/vue'
import InlineTextToolbar from './InlineTextToolbar.vue'
import NodeInsertMenu from './NodeInsertMenu.vue'
import { getNodeIcon, nodeIconId } from './nodeIcons'
import { useI18n } from '@/composables/useI18n'
import { useNodeDrag } from '@/composables/useNodeDrag'
import { useNodes } from '@/composables/useNodes'
import { useCanvasLayout } from '@/composables/useCanvasLayout'
import { resizeHandles, useNodeResize } from '@/composables/useNodeResize'
import type { ContentNode } from '@/types/node'
import type { Locale } from '@/types/profile'
import { sanitizeRichHtml } from '@/utils/sanitizeHtml'

defineOptions({ name: 'NodeRenderer' })

const props = defineProps<{
  node: ContentNode
}>()

const { isVi, contentLocale, isContentVi, setLocale } = useI18n()
const {
  editMode, nodesTree, nodesById, canvasNodeId, draggedNodeId, dropTarget, autoEditNodeId,
  resizingNodeId, gridResizePreview, activeTextId, visualSaving, runVisualChange,
  canMoveNode, canJoinRow, moveNodeOrder, pairWithNextInRow, extractFromRow, saveNodeText, saveNodeAttrs, deleteNode,
  inspectorDraft, flushInspectorSave, workspacePanel, registerActiveTextSaver, flushActiveTextSave,
} = useNodes()

const { canvasWidth, deviceAttrs, saveDeviceAttrs } = useCanvasLayout()
const shell = useTemplateRef<HTMLElement>('shell')
const { resizePreview, resizeHud, startResize, previewResize, finishResize, cancelResize, resizeWithKeys } =
  useNodeResize(
    () => ({ ...props.node, attrs: deviceAttrs(props.node.attrs, props.node.tag === 'grid') }),
    shell,
    (attrs) => saveNodeAttrs(props.node.id, saveDeviceAttrs(props.node.attrs, attrs, props.node.tag === 'grid')),
  )
const selected = computed(() => editMode.value && canvasNodeId.value === props.node.id)
const parent = computed(() => props.node.parentId ? nodesById.value.get(props.node.parentId) : undefined)
const inGrid = computed(() => parent.value?.tag === 'grid')
const effectiveAttrs = computed(() => resizePreview.value ??
  (inspectorDraft.value?.id === props.node.id ? inspectorDraft.value.attrs : deviceAttrs(props.node.attrs, props.node.tag === 'grid')))
const attachedIcon = computed(() => getNodeIcon(effectiveAttrs.value.icon))
const iconSize = computed(() => Math.min(128, Math.max(12, Number(effectiveAttrs.value.iconSize) || (props.node.tag === 'icon' ? 24 : 16))))
const iconBindings = computed(() => ({
  id: nodeIconId(effectiveAttrs.value.icon),
  style: { width: `${iconSize.value}px`, height: `${iconSize.value}px`, color: effectiveAttrs.value.iconColor },
  class: 'shrink-0',
  'aria-hidden': true,
}))
const canContainBlocks = computed(() => ['section', 'grid', 'card', 'badge-group'].includes(props.node.tag))
const hasLayout = computed(() => {
  const attrs = effectiveAttrs.value
  return inGrid.value || !!(attrs.blockWidth || attrs.minHeight || attrs.blockTop)
})
const gridColumns = computed(() => Math.min(12, Math.max(1, Math.round(Number(effectiveAttrs.value.cols)) || 1)))
const gridTemplateStyle = computed<CSSProperties>(() => {
  const cols = gridColumns.value
  const previewWidths = gridResizePreview.value?.id === props.node.id ? gridResizePreview.value.colWidths : undefined
  const rawWidths = previewWidths ?? effectiveAttrs.value.colWidths
  const customTemplate = cols > 1 && Array.isArray(rawWidths) && rawWidths.length === cols
    ? rawWidths.map((w) => `minmax(0, ${Math.max(5, Number(w) || 1)}fr)`).join(' ')
    : undefined
  return {
    ...containerStyle.value,
    '--layout-columns': cols,
    gridTemplateColumns: customTemplate,
  }
})
const shellStyle = computed<CSSProperties>(() => {
  const attrs = effectiveAttrs.value
  return {
    '--node-grid-span': inGrid.value ? Math.max(1, Math.round(Number(attrs.colSpan) || 1)) : undefined,
    '--node-grid-start': inGrid.value && attrs.colStart ? Math.max(1, Math.round(Number(attrs.colStart))) : undefined,
    minHeight: attrs.minHeight ? `${Math.max(0, Number(attrs.minHeight))}px` : undefined,
    marginTop: attrs.blockTop ? `${Number(attrs.blockTop)}px` : undefined,
    alignSelf: attrs.minHeight && inGrid.value ? 'start' : undefined,
    width: attrs.blockWidth ? `${Math.min(100, Math.max(0, Number(attrs.blockWidth)))}%` : undefined,
    marginLeft: attrs.blockOffset ? `${Math.min(100, Math.max(0, Number(attrs.blockOffset)))}%` : undefined,
  }
})

async function selectNode(event: MouseEvent) {
  if (!editMode.value) return
  event.stopPropagation()
  if (editingText.value) return
  event.preventDefault()
  // Another block is being edited inline: auto-save it first instead of freezing the editor.
  if (activeTextId.value && !(await flushActiveTextSave())) return
  if (layoutLocked.value) return
  if (canvasNodeId.value !== props.node.id) {
    void flushInspectorSave()
  }
  canvasNodeId.value = props.node.id
  shell.value?.focus({ preventScroll: true })
}

function selectWithKeyboard(event: KeyboardEvent) {
  if (!editMode.value || layoutLocked.value || event.target !== shell.value) return
  if (canvasNodeId.value !== props.node.id) {
    void flushInspectorSave()
  }
  canvasNodeId.value = props.node.id
}

function selectParent() {
  if (!parent.value) return
  void flushInspectorSave()
  canvasNodeId.value = parent.value.id
  shell.value?.parentElement?.closest<HTMLElement>('[data-node-id]')?.focus({ preventScroll: true })
}

function showSettings() {
  workspacePanel.value = 'inspector'
}

async function removeSelectedNode() {
  if (layoutLocked.value || draggedNodeId.value) return
  if (!(await flushInspectorSave())) return
  const hasChildren = props.node.children.length > 0
  const prompt = isVi.value
    ? hasChildren ? 'Xóa khối này và toàn bộ nội dung bên trong?' : 'Xóa khối này?'
    : hasChildren ? 'Delete this block and everything inside it?' : 'Delete this block?'
  if (window.confirm(prompt)) await runVisualChange(() => deleteNode(props.node.id))
}
const rawContent = computed(() => {
  if (isContentVi.value) {
    return props.node.contentVi || props.node.contentEn || ''
  }
  return props.node.contentEn || props.node.contentVi || ''
})

const safeHtml = computed(() => sanitizeRichHtml(rawContent.value))
const inlineTags = ['heading', 'text', 'list', 'badge', 'metric', 'link-button']
const canEditText = computed(() => inlineTags.includes(props.node.tag))
const editingText = computed(() => editMode.value && activeTextId.value === props.node.id)
const layoutLocked = computed(() => visualSaving.value || !!activeTextId.value || !!resizingNodeId.value)
const textElement = useTemplateRef<HTMLElement>('inlineText')
const startHtml = ref('')
const drafts = reactive<Partial<Record<Locale, string>>>({})

function translation(language: Locale) {
  return language === 'vi' ? props.node.contentVi : props.node.contentEn
}

function hasPlainText(html: string): boolean {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0
}

const emptyLangs = computed(() => ({
  vi: !hasPlainText(drafts.vi !== undefined ? drafts.vi : props.node.contentVi),
  en: !hasPlainText(drafts.en !== undefined ? drafts.en : props.node.contentEn),
}))

const inlineHtml = computed(() => {
  if (editingText.value) return startHtml.value
  if (editMode.value) return sanitizeRichHtml(translation(contentLocale.value))
  return safeHtml.value
})

const inlineKey = computed(() => editingText.value ? contentLocale.value : 'preview')

const inlineAttrs = computed(() => editMode.value ? {
  contenteditable: editingText.value && !visualSaving.value,
  tabindex: 0,
  role: editingText.value ? 'textbox' : undefined,
  'aria-label': isContentVi.value ? 'Sửa nội dung tiếng Việt' : 'Edit English content',
  'aria-multiline': editingText.value ? ['text', 'list'].includes(props.node.tag) : undefined,
  'data-placeholder': isContentVi.value ? 'Bấm để nhập nội dung tiếng Việt' : 'Click to enter English text',
} : {})

function rememberText(language: Locale) {
  if (textElement.value) drafts[language] = textElement.value.innerHTML
}

function focusInlineEnd() {
  const element = textElement.value
  if (!element) return
  element.focus()
  const selection = window.getSelection()
  if (!selection) return
  const caret = document.createRange()
  caret.selectNodeContents(element)
  caret.collapse(false)
  selection.removeAllRanges()
  selection.addRange(caret)
}

watch(contentLocale, async (language, previous) => {
  if (!editingText.value) return
  rememberText(previous)
  startHtml.value = sanitizeRichHtml(drafts[language] ?? translation(language))
  await nextTick()
  focusInlineEnd()
}, { flush: 'sync' })

function closeTextEditor(restoreFocus = false) {
  if (activeTextId.value !== props.node.id) return
  activeTextId.value = null
  delete drafts.vi
  delete drafts.en
  if (restoreFocus) void nextTick(() => shell.value?.focus({ preventScroll: true }))
}

/** Saves any edited inline text and leaves text-editing mode. Resolves false when saving failed. */
async function persistText(restoreFocus = false): Promise<boolean> {
  if (activeTextId.value !== props.node.id) return true
  rememberText(contentLocale.value)
  const changes: Partial<Pick<ContentNode, 'contentVi' | 'contentEn'>> = {}
  for (const language of ['vi', 'en'] as const) {
    const draft = drafts[language]
    if (draft === undefined) continue
    const html = sanitizeRichHtml(draft)
    if (html !== sanitizeRichHtml(translation(language))) {
      changes[language === 'vi' ? 'contentVi' : 'contentEn'] = html
    }
  }
  if (!Object.keys(changes).length) {
    closeTextEditor(restoreFocus)
    return true
  }
  for (let waited = 0; visualSaving.value && waited < 100; waited++) {
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  const saved = !visualSaving.value && await runVisualChange(() => saveNodeText(props.node.id, changes))
  // Never leave the editor locked when the page leaves edit mode, even if the save failed.
  if (saved || !editMode.value) closeTextEditor(saved && restoreFocus)
  return saved
}

watch(() => activeTextId.value === props.node.id, (active) => {
  registerActiveTextSaver(props.node.id, active ? () => persistText() : null)
  if (active) document.addEventListener('pointerdown', onOutsidePointerDown, true)
  else document.removeEventListener('pointerdown', onOutsidePointerDown, true)
}, { immediate: true, flush: 'sync' })

// Clicking anywhere outside the block being edited saves the text instead of freezing the editor.
function onOutsidePointerDown(event: PointerEvent) {
  if (event.target instanceof Node && shell.value?.contains(event.target)) return
  void flushActiveTextSave()
}

const toolsInsideTop = ref(false)
function updateToolsPlacement() {
  if (!selected.value || !shell.value) {
    toolsInsideTop.value = false
    return
  }
  toolsInsideTop.value = shell.value.getBoundingClientRect().top < 120
}

watch(selected, (isSelected) => {
  if (isSelected) {
    void nextTick(updateToolsPlacement)
    window.addEventListener('scroll', updateToolsPlacement, { passive: true })
    window.addEventListener('resize', updateToolsPlacement, { passive: true })
  } else {
    toolsInsideTop.value = false
    window.removeEventListener('scroll', updateToolsPlacement)
    window.removeEventListener('resize', updateToolsPlacement)
  }
})

watch(editMode, (enabled) => { if (!enabled && activeTextId.value === props.node.id) void flushActiveTextSave() }, { flush: 'sync' })
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutsidePointerDown, true)
  window.removeEventListener('scroll', updateToolsPlacement)
  window.removeEventListener('resize', updateToolsPlacement)
  registerActiveTextSaver(props.node.id, null)
  closeTextEditor()
})

let startingText = false

async function startTextEditor(event?: Event) {
  if (!editMode.value || editingText.value || startingText) return
  event?.stopPropagation()
  event?.preventDefault()
  if (layoutLocked.value) return
  startingText = true
  try {
    if (!(await flushInspectorSave())) return
    canvasNodeId.value = props.node.id
    startHtml.value = sanitizeRichHtml(translation(contentLocale.value))
    activeTextId.value = props.node.id
    await nextTick()
    focusInlineEnd()
  } finally {
    startingText = false
  }
}

let textPointerStart: { x: number; y: number } | null = null

function rememberTextPointer(event: PointerEvent) {
  textPointerStart = { x: event.clientX, y: event.clientY }
}

// A block that is already selected starts editing on a single plain click on its text.
function onTextClick(event: MouseEvent) {
  if (!editMode.value || editingText.value || !selected.value || !canEditText.value || layoutLocked.value) return
  const start = textPointerStart
  textPointerStart = null
  if (event.button !== 0 || event.detail === 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
  if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return
  void startTextEditor(event)
}

watch(autoEditNodeId, (id) => {
  if (id !== props.node.id) return
  autoEditNodeId.value = null
  void startTextEditor()
}, { immediate: true, flush: 'post' })

async function saveText() {
  if (!editingText.value || visualSaving.value) return
  await flushActiveTextSave()
  if (activeTextId.value === null) void nextTick(() => shell.value?.focus({ preventScroll: true }))
}

function handleTextKey(event: KeyboardEvent) {
  if (!editMode.value || event.isComposing) return
  if (event.key === 'Escape' && editingText.value && !visualSaving.value) {
    event.preventDefault()
    event.stopPropagation()
    closeTextEditor(true)
    return
  }
  if (event.key !== 'Enter') return
  event.preventDefault()
  if (!editingText.value) {
    void startTextEditor()
  } else if (event.ctrlKey || event.metaKey || !['text', 'list'].includes(props.node.tag)) {
    void saveText()
  } else {
    document.execCommand('insertLineBreak')
  }
}

function pasteText(event: ClipboardEvent) {
  if (!editingText.value) return
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain') ?? ''
  const multiline = ['text', 'list'].includes(props.node.tag)
  document.execCommand('insertText', false, multiline ? text : text.replace(/[\r\n]+/g, ' '))
  rememberText(contentLocale.value)
}

const textEvents = {
  pointerdown: rememberTextPointer,
  click: onTextClick,
  dblclick: startTextEditor,
  keydown: handleTextKey,
  paste: pasteText,
  input: () => rememberText(contentLocale.value),
}
const siblings = computed(() => parent.value?.children ?? nodesTree.value)
const siblingIndex = computed(() => siblings.value.findIndex((node) => node.id === props.node.id))
const prevSibling = computed(() => siblingIndex.value > 0 ? siblings.value[siblingIndex.value - 1] : undefined)
const nextSibling = computed(() => siblings.value[siblingIndex.value + 1])
const isHorizontalParent = computed(() => {
  if (!parent.value) return false
  if (parent.value.tag === 'badge-group') return true
  if (parent.value.tag === 'grid') return (deviceAttrs(parent.value.attrs, true).cols ?? 2) > 1
  if (['card', 'section'].includes(parent.value.tag)) {
    return deviceAttrs(parent.value.attrs, false).stackDirection === 'row'
  }
  return false
})
const pairDirection = computed<'next' | 'prev' | null>(() => {
  if (isHorizontalParent.value || props.node.tag === 'section') return null
  if (nextSibling.value && canJoinRow(props.node.id, nextSibling.value.id)) return 'next'
  if (prevSibling.value && canJoinRow(props.node.id, prevSibling.value.id)) return 'prev'
  return null
})
const pairButtonLabel = computed(() => {
  if (pairDirection.value === 'prev') {
    return isVi.value ? 'Ghép cùng hàng với khối trên' : 'Put on same row with block above'
  }
  return isVi.value ? 'Ghép cùng hàng với khối dưới' : 'Put on same row with block below'
})
const dropEdge = computed(() => dropTarget.value?.id === props.node.id ? dropTarget.value.edge : undefined)
const dropPlacement = computed(() => dropTarget.value?.id === props.node.id ? dropTarget.value.placement : undefined)
const acceptsInside = computed(() => canContainBlocks.value && draggedNodeId.value &&
  canMoveNode(draggedNodeId.value, props.node.id, 'inside'))

const { startMove, cancelMove, isDraggingGesture } = useNodeDrag({
  getNode: () => props.node,
  selected,
  layoutLocked,
  siblings,
  siblingIndex,
  onBeforeDrag: () => { void flushInspectorSave() },
})

function cancelNodeAction(event: KeyboardEvent) {
  if (!selected.value || visualSaving.value) return
  if (isDraggingGesture() || resizingNodeId.value === props.node.id) {
    event.stopPropagation()
    cancelMove()
    cancelResize()
  }
}

const paddingClass = computed(() => {
  const p = effectiveAttrs.value?.padding
  if (p === 'none') return 'p-0'
  if (p === 'sm') return 'p-4'
  if (p === 'lg') return canvasWidth.value >= 640 ? 'p-8' : 'p-6'
  return canvasWidth.value >= 640 ? 'p-6' : 'p-5'
})

const sectionPaddingClass = computed(() => {
  const p = effectiveAttrs.value?.padding
  if (p === 'none') return 'py-2'
  if (p === 'sm') return 'py-6'
  if (p === 'lg') return canvasWidth.value >= 640 ? 'pt-12 pb-8' : 'py-8'
  return 'py-8'
})

const roundedClass = computed(() => {
  const r = effectiveAttrs.value?.rounded
  if (r === 'none') return 'rounded-none'
  if (r === 'sm') return 'rounded'
  if (r === 'md') return 'rounded-md'
  if (r === 'lg') return 'rounded-lg'
  if (r === 'xl') return 'rounded-xl'
  if (r === '2xl') return 'rounded-2xl'
  if (r === '3xl') return 'rounded-3xl'
  if (r === 'full') return 'rounded-full'
  return 'rounded-lg'
})

const shadowClass = computed(() => {
  const s = effectiveAttrs.value?.shadow
  if (s === 'sm') return 'shadow-sm'
  if (s === 'md') return 'shadow-md'
  if (s === 'lg') return 'shadow-lg'
  return ''
})

const fontSizeClass = computed(() => {
  const f = effectiveAttrs.value?.fontSize
  switch (f) {
    case 'xs':
      return 'text-xs'
    case 'sm':
      return 'text-sm'
    case 'lg':
      return 'text-lg'
    case 'xl':
      return 'text-xl'
    case '2xl':
      return canvasWidth.value >= 640 ? 'text-3xl' : 'text-2xl'
    case '3xl':
      return canvasWidth.value >= 640 ? 'text-4xl' : 'text-3xl'
    case '4xl':
      return canvasWidth.value >= 640 ? 'text-5xl' : 'text-3xl'
    default:
      return 'text-base'
  }
})

const alignClass = computed(() => {
  const a = effectiveAttrs.value?.align
  if (a === 'center') return 'text-center'
  if (a === 'right') return 'text-right'
  return 'text-left'
})

const gridGapClass = computed(() => {
  const gap = Number(effectiveAttrs.value?.gap ?? 4)
  if (gap <= 2) return 'gap-2'
  if (gap === 3) return 'gap-3'
  if (gap === 5) return 'gap-5'
  if (gap >= 6) return 'gap-6'
  return 'gap-4'
})

const stackStyle = computed<CSSProperties>(() => ({
  flexDirection: effectiveAttrs.value.stackDirection || 'column',
  flexWrap: effectiveAttrs.value.stackWrap ? 'wrap' : undefined,
  justifyContent: effectiveAttrs.value.stackJustify,
  alignItems: effectiveAttrs.value.stackDirection === 'row' ? 'flex-start' : undefined,
  gap: effectiveAttrs.value.gap ? `${Math.min(24, Math.max(0, Number(effectiveAttrs.value.gap))) * 4}px` : undefined,
}))

const safeLink = computed(() => {
  try {
    const value = effectiveAttrs.value.href?.trim() || '#'
    if (value.startsWith('//')) return '#'
    const url = new URL(value, 'https://portfolio.invalid/')
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol) ? value : '#'
  } catch {
    return '#'
  }
})

const containerStyle = computed(() => {
  const style: Record<string, string> = {}
  if (effectiveAttrs.value?.bgColor && effectiveAttrs.value.bgColor !== 'transparent') {
    style.backgroundColor = String(effectiveAttrs.value.bgColor)
  }
  if (effectiveAttrs.value?.textColor) {
    style.color = String(effectiveAttrs.value.textColor)
  }
  if (effectiveAttrs.value?.borderColor) {
    style.borderColor = String(effectiveAttrs.value.borderColor)
  }
  if (effectiveAttrs.value?.borderWidth) {
    style.borderWidth = `${effectiveAttrs.value.borderWidth}px`
  }
  if (effectiveAttrs.value?.borderStyle) {
    style.borderStyle = String(effectiveAttrs.value.borderStyle)
  }
  return style
})

const headingTag = computed(() => {
  const level = effectiveAttrs.value?.level
  if (level === 'h1' || level === 'h2' || level === 'h3' || level === 'h4') {
    return level
  }
  return 'h2'
})
</script>

<template>
  <div
    ref="shell"
    v-show="!effectiveAttrs.hidden || selected"
    :class="[editMode || hasLayout ? 'node-shell relative min-w-0' : 'contents', { 'visual-node': editMode }]"
    :style="hasLayout ? shellStyle : undefined"
    :data-grid-item="inGrid || undefined"
    :data-grid-positioned="(inGrid && effectiveAttrs.colStart) || undefined"
    :data-sized-height="!!effectiveAttrs.minHeight || undefined"
    :data-node-id="editMode ? node.id : undefined"
    :data-hidden-block="effectiveAttrs.hidden || undefined"
    :data-selected="selected || undefined"
    :data-editing="editingText || undefined"
    :data-moving="draggedNodeId === node.id || undefined"
    :data-drop-edge="dropEdge || undefined"
    :tabindex="editMode ? 0 : undefined"
    :aria-label="editMode ? node.tag : undefined"
    @click="selectNode"
    @pointerdown="startMove($event)"
    @dragstart="editMode && $event.preventDefault()"
    @keydown.enter.self="selectWithKeyboard"
    @keydown.esc="cancelNodeAction"
  >
    <div
      v-if="selected"
      class="node-tools no-print absolute right-0 z-30 flex max-w-[calc(100vw-2rem)] flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 text-xs text-slate-700 shadow-md"
      :class="toolsInsideTop ? 'top-1.5 right-1.5' : 'bottom-full mb-1'"
      data-editor-control
      @click.stop
    >
      <InlineTextToolbar
        v-if="editingText"
        :text-element="textElement"
        :node-tag="node.tag"
        :saving="visualSaving"
        :empty-langs="emptyLangs"
        @save="saveText"
        @cancel="closeTextEditor(true)"
        @input="rememberText(contentLocale)"
        @switch-locale="setLocale($event)"
      />
      <template v-else>
        <button
          type="button"
          class="node-tool touch-none cursor-grab active:cursor-grabbing"
          :disabled="layoutLocked || (!node.parentId && siblings.length < 2)"
          :aria-label="isVi ? 'Kéo để di chuyển' : 'Drag to move'"
          :title="isVi ? 'Kéo để di chuyển' : 'Drag to move'"
          @pointerdown.stop="startMove($event, true)"
        >
          <GripVertical class="size-3.5" />
        </button>
        <button
          type="button"
          class="node-tool"
          :disabled="layoutLocked || siblingIndex <= 0"
          :aria-label="isHorizontalParent ? (isVi ? 'Sang trái' : 'Move left') : (isVi ? 'Đưa lên trên' : 'Move up')"
          :title="isHorizontalParent ? (isVi ? 'Sang trái' : 'Move left') : (isVi ? 'Đưa lên trên' : 'Move up')"
          @click="runVisualChange(() => moveNodeOrder(node, -1))"
        >
          <ArrowLeft v-if="isHorizontalParent" class="size-3.5" />
          <ArrowUp v-else class="size-3.5" />
        </button>
        <button
          type="button"
          class="node-tool"
          :disabled="layoutLocked || siblingIndex >= siblings.length - 1"
          :aria-label="isHorizontalParent ? (isVi ? 'Sang phải' : 'Move right') : (isVi ? 'Đưa xuống dưới' : 'Move down')"
          :title="isHorizontalParent ? (isVi ? 'Sang phải' : 'Move right') : (isVi ? 'Đưa xuống dưới' : 'Move down')"
          @click="runVisualChange(() => moveNodeOrder(node, 1))"
        >
          <ArrowRight v-if="isHorizontalParent" class="size-3.5" />
          <ArrowDown v-else class="size-3.5" />
        </button>
        <button
          v-if="pairDirection"
          type="button"
          class="node-tool text-blue-700"
          :disabled="layoutLocked"
          :aria-label="pairButtonLabel"
          :title="pairButtonLabel"
          @click="pairWithNextInRow(node.id)"
        >
          <Columns2 class="size-3.5" />
        </button>
        <button
          v-if="inGrid"
          type="button"
          class="node-tool text-blue-700"
          :disabled="layoutLocked"
          :aria-label="isVi ? 'Tách ra hàng riêng' : 'Move to its own row'"
          :title="isVi ? 'Tách ra hàng riêng' : 'Move to its own row'"
          @click="extractFromRow(node.id)"
        >
          <Rows2 class="size-3.5" />
        </button>
        <button v-if="canEditText" type="button" class="node-tool" :disabled="layoutLocked" :aria-label="isVi ? 'Sửa chữ' : 'Edit text'" :title="isVi ? 'Sửa chữ' : 'Edit text'" @click="startTextEditor">
          <Pencil class="size-3.5" />
        </button>
        <button v-if="parent" type="button" class="node-tool" :disabled="layoutLocked" :aria-label="isVi ? 'Chọn khối cha' : 'Select parent block'" :title="isVi ? 'Chọn khối cha' : 'Select parent block'" @click="selectParent">
          <CornerUpLeft class="size-3.5" />
        </button>
        <button type="button" class="node-tool" :disabled="layoutLocked" :aria-label="isVi ? 'Thiết lập khối' : 'Block settings'" :title="isVi ? 'Thiết lập khối' : 'Block settings'" @click="showSettings">
          <Settings2 class="size-3.5" />
        </button>
        <button
          type="button"
          class="node-tool inline-flex items-center gap-1 text-rose-700 hover:bg-rose-50"
          :disabled="layoutLocked || !!draggedNodeId"
          :aria-label="isVi ? 'Xóa khối' : 'Delete block'"
          :title="isVi ? 'Xóa khối' : 'Delete block'"
          @click="removeSelectedNode"
        >
          <Trash2 class="size-3.5" />
          <span class="hidden sm:inline">{{ isVi ? 'Xóa' : 'Delete' }}</span>
        </button>
      </template>
    </div>
    <template v-if="selected && !editingText">
      <button
        v-for="{ edge, vi, en } in resizeHandles"
        :key="edge"
        type="button"
        class="resize-handle no-print"
        :data-edge="edge"
        :disabled="visualSaving || !!draggedNodeId"
        :aria-label="isVi ? `Đổi kích thước: ${vi}` : `Resize: ${en}`"
        :title="isVi ? vi : en"
        data-editor-control
        @click.stop
        @pointerdown="startResize($event, edge)"
        @pointermove="previewResize"
        @pointerup="finishResize"
        @pointercancel="cancelResize"
        @keydown="resizeWithKeys($event, edge)"
      />
      <span
        v-if="resizeHud"
        class="no-print pointer-events-none absolute left-1/2 -bottom-7 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/90 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white shadow-md"
        aria-hidden="true"
      >
        {{ resizeHud }}
      </span>
      <div v-if="!draggedNodeId && !resizingNodeId" class="node-add no-print">
        <NodeInsertMenu v-if="canContainBlocks && (node.tag !== 'card' || node.children.length)" :parent-id="node.id" :parent-tag="node.tag" :label="isVi ? 'Thêm khối vào đây' : 'Add block inside'" />
        <NodeInsertMenu v-if="siblingIndex === 0" :parent-id="node.parentId" :parent-tag="parent?.tag" :before-id="node.id" :label="isVi ? 'Chèn trước' : 'Insert before'" />
        <NodeInsertMenu :parent-id="node.parentId" :parent-tag="parent?.tag" :before-id="nextSibling?.id" :label="isVi ? 'Chèn sau' : 'Insert after'" />
      </div>
    </template>
    <div
      v-if="dropEdge === 'left' || dropEdge === 'right'"
      class="drop-side-zone no-print"
      :data-edge="dropEdge"
      aria-hidden="true"
    />
    <div
      v-if="dropEdge"
      class="drop-indicator no-print"
      :data-edge="dropEdge"
      :data-placement="dropPlacement || undefined"
      aria-hidden="true"
    >
      <span v-if="dropEdge !== 'inside'" class="drop-indicator-pill">
        {{
          dropTarget?.placement === 'row-before'
            ? (isVi ? '← Cùng hàng (trái)' : '← Same row (left)')
            : dropTarget?.placement === 'row-after'
              ? (isVi ? 'Cùng hàng (phải) →' : 'Same row (right) →')
              : dropEdge === 'left'
                ? (isVi ? '← Chèn bên trái' : '← Insert left')
                : dropEdge === 'right'
                  ? (isVi ? 'Chèn bên phải →' : 'Insert right →')
                  : dropTarget?.placement === 'before'
                    ? (isVi ? '↑ Chèn phía trên' : '↑ Insert above')
                    : (isVi ? '↓ Chèn phía dưới' : '↓ Insert below')
        }}
      </span>
    </div>
    <div
      v-if="editMode && acceptsInside"
      class="no-print absolute right-2 top-3 z-20 rounded-md border border-dashed px-2.5 py-1 text-xs font-semibold transition-all"
      :class="dropEdge === 'inside'
        ? 'scale-105 border-blue-700 bg-blue-600 text-white shadow-md'
        : 'border-blue-500 bg-blue-50/95 text-blue-800'"
      :data-drop-inside="node.id"
    >
      {{ isVi ? 'Thả vào đây' : 'Drop inside' }}
    </div>
    <!-- SECTION -->
    <section
      v-if="node.tag === 'section'"
      :id="effectiveAttrs?.anchor || undefined"
      class="relative"
      :class="sectionPaddingClass"
      :style="containerStyle"
    >

      <div class="flex gap-4" :style="stackStyle">
        <NodeRenderer v-for="child in node.children" :key="child.id" :node="child" />
      </div>
    </section>

    <!-- GRID -->
    <div
      v-else-if="node.tag === 'grid'"
      class="node-grid relative grid"
      :class="[gridGapClass, editMode && !node.children.length ? 'min-h-12' : '']"
      :style="gridTemplateStyle"
    >
      <NodeRenderer v-for="child in node.children" :key="child.id" :node="child" />
    </div>

    <!-- CARD -->
    <div
      v-else-if="node.tag === 'card'"
      class="node-card relative border transition-all"
      :class="[
        paddingClass,
        roundedClass,
        shadowClass,
        !effectiveAttrs?.bgColor ? 'bg-white' : '',
        !effectiveAttrs?.borderColor ? 'border-zinc-200' : '',
      ]"
      :style="containerStyle"
    >
      <div
        class="flex"
        :class="[
          effectiveAttrs?.divideY ? 'divide-y divide-zinc-100 gap-0' : 'gap-3.5',
          editMode && !node.children.length ? 'min-h-12' : '',
        ]"
        :style="stackStyle"
      >
        <NodeRenderer v-for="child in node.children" :key="child.id" :node="child" />
        <NodeInsertMenu
          v-if="editMode && !node.children.length"
          class="no-print self-start"
          :parent-id="node.id"
          :parent-tag="node.tag"
          :label="isVi ? 'Thêm khối vào đây' : 'Add block inside'"
        />
      </div>
    </div>

    <!-- HEADING -->
    <component
      :is="headingTag"
      v-else-if="node.tag === 'heading'"
      class="relative font-bold tracking-tight"
      :class="[
        fontSizeClass,
        alignClass,
      ]"
      :style="containerStyle"
    >
      <span :class="attachedIcon ? 'inline-flex items-baseline gap-2' : ''">
        <component v-if="attachedIcon" :is="attachedIcon.component" v-bind="iconBindings" />
        <span :key="inlineKey" ref="inlineText" v-bind="inlineAttrs" v-on="textEvents" v-html="inlineHtml" />
      </span>
    </component>

    <!-- TEXT / LIST (Rich HTML with inline tags & colors) -->
    <div
      v-else-if="node.tag === 'text' || node.tag === 'list'"
      class="rich-node-content relative leading-relaxed"
      :class="[
        fontSizeClass,
        alignClass,
      ]"
      :style="containerStyle"
    >
      <div :class="attachedIcon ? 'flex items-start gap-2' : ''">
        <component v-if="attachedIcon" :is="attachedIcon.component" v-bind="iconBindings" />
        <div :key="inlineKey" ref="inlineText" class="min-w-0 flex-1" v-bind="inlineAttrs" v-on="textEvents" v-html="inlineHtml" />
      </div>
    </div>

    <!-- BADGE GROUP -->
    <div
      v-else-if="node.tag === 'badge-group'"
      class="relative flex flex-wrap items-center"
      :class="[
        Number(effectiveAttrs?.gap ?? 2) >= 3 ? 'gap-3' : 'gap-2',
        editMode && !node.children.length ? 'min-h-8' : '',
      ]"
    >
      <NodeRenderer v-for="child in node.children" :key="child.id" :node="child" />
    </div>

    <!-- BADGE -->
    <span
      v-else-if="node.tag === 'badge'"
      class="inline-flex max-w-full min-w-0 items-center gap-1.5 border px-2 py-0.5 text-xs font-medium"
      :class="[
        effectiveAttrs?.rounded ? roundedClass : 'rounded',
        shadowClass,
        effectiveAttrs?.mono ? 'font-mono' : '',
        !effectiveAttrs?.bgColor ? 'bg-zinc-50' : '',
        !effectiveAttrs?.textColor ? 'text-zinc-700' : '',
        !effectiveAttrs?.borderColor ? 'border-zinc-200' : '',
      ]"
      :style="containerStyle"
    >
      <span
        v-if="effectiveAttrs?.dotColor"
        class="h-1.5 w-1.5 shrink-0 rounded-full"
        :style="{ backgroundColor: String(effectiveAttrs.dotColor) }"
      />
      <component v-if="attachedIcon" :is="attachedIcon.component" v-bind="iconBindings" />
      <span :key="inlineKey" ref="inlineText" class="min-w-0 break-words [overflow-wrap:anywhere]" v-bind="inlineAttrs" v-on="textEvents" v-html="inlineHtml" />
    </span>

    <div v-else-if="node.tag === 'icon'" class="relative" :class="alignClass" :style="containerStyle">
      <component :is="attachedIcon?.component || Star" v-bind="iconBindings" class="inline-block" />
    </div>

    <!-- METRIC -->
    <div
      v-else-if="node.tag === 'metric'"
      class="rounded-lg border border-transparent p-3.5"
      :style="containerStyle"
    >
      <div
        class="font-mono text-2xl font-bold tracking-tight"
        :style="{ color: effectiveAttrs.valueColor || 'var(--cv-primary, #1d4ed8)' }"
      >
        {{ effectiveAttrs?.value || '0' }}
      </div>
      <div
        class="mt-0.5 text-xs font-medium"
        :style="{ color: effectiveAttrs.labelColor || '#64748b' }"
        :key="inlineKey"
        ref="inlineText"
        v-bind="inlineAttrs"
        v-on="textEvents"
        v-html="inlineHtml"
      />
    </div>

    <!-- LINK BUTTON -->
    <a
      v-else-if="node.tag === 'link-button'"
      :href="safeLink"
      :target="effectiveAttrs?.target === '_blank' ? '_blank' : undefined"
      :rel="effectiveAttrs?.target === '_blank' ? 'noopener noreferrer' : undefined"
      class="inline-flex max-w-full min-w-0 items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-90"
      :class="[
        effectiveAttrs?.rounded ? roundedClass : 'rounded',
        shadowClass,
        !effectiveAttrs?.bgColor ? 'bg-zinc-900' : '',
        !effectiveAttrs?.textColor ? 'text-white' : '',
        !effectiveAttrs?.borderColor ? 'border-transparent' : '',
      ]"
      :style="containerStyle"
      @click="editMode && $event.preventDefault()"
    >
      <component v-if="attachedIcon" :is="attachedIcon.component" v-bind="iconBindings" />
      <ExternalLink v-else class="h-3.5 w-3.5 shrink-0" />
      <span :key="inlineKey" ref="inlineText" class="min-w-0 break-words [overflow-wrap:anywhere]" v-bind="inlineAttrs" v-on="textEvents" v-html="inlineHtml" />
    </a>

    <!-- IMAGE -->
    <div
      v-else-if="node.tag === 'image'"
    >
      <img
        v-if="effectiveAttrs?.src"
        :src="effectiveAttrs.src"
        :alt="String(effectiveAttrs?.alt || rawContent || 'image')"
        class="max-w-full object-cover"
        :class="roundedClass"
        :style="effectiveAttrs.width ? { width: effectiveAttrs.width } : undefined"
      />
      <p v-else-if="editMode" class="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-sm text-slate-500">
        {{ isVi ? 'Thêm đường dẫn ảnh trong Thiết lập.' : 'Add an image URL in Settings.' }}
      </p>
    </div>

    <!-- DIVIDER -->
    <hr
      v-else-if="node.tag === 'divider'"
      class="my-2 border-t"
      :style="{ borderColor: effectiveAttrs.borderColor || '#e2e8f0' }"
    />

    <!-- CONTACT FORM (temporarily disabled) -->
    <template v-else-if="node.tag === 'contact-form'" />

    <!-- FALLBACK CUSTOM TAG -->
    <div
      v-else
      class="relative rounded-xl border p-3"
      :style="containerStyle"
    >
      <div v-if="safeHtml" class="rich-node-content" v-html="safeHtml" />
      <NodeRenderer v-for="child in node.children" :key="child.id" :node="child" />
    </div>
  </div>
</template>

<style scoped>
.node-grid { grid-template-columns: repeat(var(--layout-columns), minmax(0, 1fr)); }
.node-grid > [data-grid-item] {
  min-width: 0;
  overflow-wrap: anywhere;
  --effective-span: min(var(--node-grid-span, 1), var(--layout-columns));
  grid-column-end: span var(--effective-span);
}
.node-grid > [data-grid-positioned] {
  grid-column-start: min(var(--node-grid-start), calc(var(--layout-columns) - var(--effective-span) + 1));
}
.node-shell > .node-card { height: 100%; }
.node-shell[data-sized-height] { display: grid; }

.visual-node { border-radius: 0.375rem; transition: outline-color 120ms ease; }
.visual-node:hover:not(:has(.visual-node:hover, [data-editor-control]:hover)) {
  outline: 1.5px solid rgba(37, 99, 235, 0.55);
  outline-offset: 2px;
}
.visual-node[data-selected] {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}
.visual-node[data-selected]:not([data-editing]) {
  cursor: grab;
  user-select: none;
}
.visual-node[data-hidden-block] { opacity: 0.5; }
.visual-node[data-moving] {
  opacity: 0.4;
  outline: 2px dashed #2563eb;
  outline-offset: 2px;
  background-color: rgba(37, 99, 235, 0.06);
  cursor: grabbing;
  pointer-events: none;
}

.node-add {
  position: absolute;
  z-index: 15;
  top: calc(100% + 0.375rem);
  right: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: end;
  gap: 0.25rem;
  width: max-content;
  max-width: calc(100vw - 2rem);
}

.resize-handle {
  position: absolute;
  z-index: 15;
  width: 1rem;
  height: 1rem;
  display: grid;
  place-items: center;
  touch-action: none;
}
.resize-handle::before {
  content: '';
  width: 0.625rem;
  height: 0.625rem;
  border: 1px solid #2563eb;
  border-radius: 0.125rem;
  background: white;
}
.resize-handle:hover::before, .resize-handle:focus-visible::before { background: #2563eb; }
.resize-handle[data-edge='w'], .resize-handle[data-edge='e'] { top: 50%; cursor: ew-resize; }
.resize-handle[data-edge='w']::before, .resize-handle[data-edge='e']::before { height: 1rem; }
.resize-handle[data-edge='s'] { left: 50%; top: 100%; transform: translate(-50%, -50%); cursor: ns-resize; }
.resize-handle[data-edge='s']::before { width: 1rem; }
.resize-handle[data-edge$='w'] { left: 0; transform: translate(-50%, -50%); }
.resize-handle[data-edge$='e'] { right: 0; transform: translate(50%, -50%); }
.resize-handle[data-edge^='n'] { top: 0; }
.resize-handle[data-edge^='s'] { top: 100%; }
.resize-handle[data-edge='nw'], .resize-handle[data-edge='se'] { cursor: nwse-resize; }
.resize-handle[data-edge='ne'], .resize-handle[data-edge='sw'] { cursor: nesw-resize; }

.node-tool {
  border-radius: 0.375rem;
  padding: 0.25rem;
}

.node-tool:hover { background-color: #f1f5f9; }
.node-tool:disabled { opacity: 0.35; }
.node-tool svg { pointer-events: none; }

[data-placeholder] { cursor: default; }

[data-placeholder]:empty::before {
  content: attr(data-placeholder);
  opacity: 0.65;
}

[contenteditable='true'] {
  cursor: text;
  outline: 2px solid #2563eb;
  outline-offset: 3px;
  border-radius: 0.25rem;
}

.drop-side-zone {
  position: absolute;
  top: 0;
  bottom: 0;
  width: min(28%, 7.5rem);
  pointer-events: none;
  z-index: 38;
  border-radius: 0.375rem;
}
.drop-side-zone[data-edge='left'] {
  left: 0;
  background: linear-gradient(90deg, rgba(37, 99, 235, 0.2), rgba(37, 99, 235, 0.02));
  border-right: 1.5px dashed rgba(37, 99, 235, 0.45);
}
.drop-side-zone[data-edge='right'] {
  right: 0;
  background: linear-gradient(270deg, rgba(37, 99, 235, 0.2), rgba(37, 99, 235, 0.02));
  border-left: 1.5px dashed rgba(37, 99, 235, 0.45);
}

.drop-indicator {
  position: absolute;
  pointer-events: none;
  z-index: 40;
}
.drop-indicator[data-edge='top'],
.drop-indicator[data-edge='bottom'] {
  left: -2px;
  right: -2px;
  height: 3.5px;
  border-radius: 9999px;
  background: #2563eb;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.28);
}
.drop-indicator[data-edge='top'] { top: -2px; }
.drop-indicator[data-edge='bottom'] { bottom: -2px; }
.drop-indicator[data-edge='left'],
.drop-indicator[data-edge='right'] {
  top: -2px;
  bottom: -2px;
  width: 3.5px;
  border-radius: 9999px;
  background: #2563eb;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.28);
}
.drop-indicator[data-edge='left'] { left: -2px; }
.drop-indicator[data-edge='right'] { right: -2px; }
.drop-indicator[data-edge='top']::before,
.drop-indicator[data-edge='top']::after,
.drop-indicator[data-edge='bottom']::before,
.drop-indicator[data-edge='bottom']::after,
.drop-indicator[data-edge='left']::before,
.drop-indicator[data-edge='left']::after,
.drop-indicator[data-edge='right']::before,
.drop-indicator[data-edge='right']::after {
  content: '';
  position: absolute;
  width: 9px;
  height: 9px;
  border-radius: 9999px;
  background: #2563eb;
  border: 2px solid #fff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
}
.drop-indicator[data-edge='top']::before,
.drop-indicator[data-edge='bottom']::before { left: -3px; top: 50%; transform: translateY(-50%); }
.drop-indicator[data-edge='top']::after,
.drop-indicator[data-edge='bottom']::after { right: -3px; top: 50%; transform: translateY(-50%); }
.drop-indicator[data-edge='left']::before,
.drop-indicator[data-edge='right']::before { top: -3px; left: 50%; transform: translateX(-50%); }
.drop-indicator[data-edge='left']::after,
.drop-indicator[data-edge='right']::after { bottom: -3px; left: 50%; transform: translateX(-50%); }
.drop-indicator-pill {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  white-space: nowrap;
  border-radius: 9999px;
  background: #2563eb;
  color: #fff;
  padding: 2px 8px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.4;
  box-shadow: 0 2px 6px rgba(37, 99, 235, 0.35);
}
.drop-indicator[data-edge='left'] .drop-indicator-pill {
  left: 0.5rem;
  transform: translateY(-50%);
}
.drop-indicator[data-edge='right'] .drop-indicator-pill {
  left: auto;
  right: 0.5rem;
  transform: translateY(-50%);
}
.drop-indicator[data-edge='inside'] {
  inset: 0;
  border-radius: 0.5rem;
  border: 2px dashed #2563eb;
  background: rgba(37, 99, 235, 0.1);
}

@media (hover: none) {
  .node-tool { padding: 0.4rem; }
  .resize-handle { width: 1.5rem; height: 1.5rem; }
}
</style>
