import { ref } from 'vue'
import type { Editor } from '@tiptap/core'
import { Fragment, type Mark, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model'
import { isDarkColor, normalizeHex, relativeLuminance } from '@/utils/pageTheme'

export const selectedBlockPos = ref<number | null>(null)
export const inspectorRequestCount = ref(0)

export const MULTI_SELECT_META = 'cv-multi-select-refresh'
export const MULTI_SELECT_KEEP_META = 'cv-multi-select-keep'

export const multiSelectedPositions = ref<number[]>([])
export const multiSelectAnchorPos = ref<number | null>(null)
export const multiSelectPreviewAction = ref<'none' | 'merge' | 'unwrap'>('none')
export const multiSelectToast = ref<{ message: string; canUndo: boolean } | null>(null)

let toastTimer: ReturnType<typeof setTimeout> | null = null

export function showMultiSelectToast(message: string, canUndo = true) {
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
  multiSelectToast.value = { message, canUndo }
  toastTimer = setTimeout(() => {
    multiSelectToast.value = null
    toastTimer = null
  }, 3500)
}

export function clearMultiSelectToast() {
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
  multiSelectToast.value = null
}

export function requestOpenBlockSettings(pos: number | null) {
  selectedBlockPos.value = pos
  inspectorRequestCount.value++
}

export function moveBlockNode(editor: Editor, getPos: () => number | undefined, direction: -1 | 1): boolean {
  const pos = getPos()
  if (typeof pos !== 'number') return false
  const { state, view } = editor
  const resolved = state.doc.resolve(pos)
  const parent = resolved.parent
  const index = resolved.index()
  const targetIndex = index + direction
  if (targetIndex < 0 || targetIndex >= parent.childCount) return false

  const node = parent.child(index)
  const neighbor = parent.child(targetIndex)
  const tr = state.tr

  if (direction === -1) {
    const neighborPos = pos - neighbor.nodeSize
    tr.delete(pos, pos + node.nodeSize)
    tr.insert(neighborPos, node)
  } else {
    const afterNeighborPos = pos + node.nodeSize + neighbor.nodeSize
    tr.insert(afterNeighborPos, node)
    tr.delete(pos, pos + node.nodeSize)
  }

  view.dispatch(tr.scrollIntoView())
  return true
}

export function duplicateBlockNode(editor: Editor, getPos: () => number | undefined): boolean {
  const pos = getPos()
  if (typeof pos !== 'number') return false
  const { state, view } = editor
  const node = state.doc.nodeAt(pos)
  if (!node) return false
  const copy = node.type.create(JSON.parse(JSON.stringify(node.attrs)), node.content, node.marks)
  const tr = state.tr.insert(pos + node.nodeSize, copy)
  view.dispatch(tr.scrollIntoView())
  return true
}

export function deleteBlockNode(editor: Editor, getPos: () => number | undefined): boolean {
  const pos = getPos()
  if (typeof pos !== 'number') return false
  const { state, view } = editor
  const node = state.doc.nodeAt(pos)
  if (!node) return false
  const tr = state.tr.delete(pos, pos + node.nodeSize)
  view.dispatch(tr.scrollIntoView())
  if (selectedBlockPos.value === pos) selectedBlockPos.value = null
  return true
}

export function moveTableRow(editor: Editor, rowPos: number, direction: -1 | 1): boolean {
  const { state, view } = editor
  if (rowPos < 0 || rowPos >= state.doc.content.size) return false
  const resolved = state.doc.resolve(rowPos)
  const table = resolved.parent
  if (table.type.name !== 'table') return false

  const index = resolved.index()
  const targetIndex = index + direction
  if (targetIndex < 0 || targetIndex >= table.childCount) return false

  const row = table.child(index)
  const neighbor = table.child(targetIndex)
  const tr = state.tr

  if (direction === -1) {
    const neighborPos = rowPos - neighbor.nodeSize
    tr.delete(rowPos, rowPos + row.nodeSize)
    tr.insert(neighborPos, row)
  } else {
    const afterNeighborPos = rowPos + row.nodeSize + neighbor.nodeSize
    tr.insert(afterNeighborPos, row)
    tr.delete(rowPos, rowPos + row.nodeSize)
  }

  view.dispatch(tr.scrollIntoView())
  return true
}

export function insertTableRowBelow(editor: Editor, rowPos: number): boolean {
  const { state, view } = editor
  if (rowPos < 0 || rowPos >= state.doc.content.size) return false
  const row = state.doc.nodeAt(rowPos)
  if (!row || row.type.name !== 'tableRow') return false

  const emptyCells = []
  for (let i = 0; i < row.childCount; i++) {
    const cell = row.child(i)
    const emptyCell = cell.type.createAndFill(cell.attrs)
    if (emptyCell) emptyCells.push(emptyCell)
  }
  if (!emptyCells.length) return false

  const newRow = row.type.create(row.attrs, emptyCells)
  const insertAt = rowPos + row.nodeSize
  const tr = state.tr.insert(insertAt, newRow)
  view.dispatch(tr.scrollIntoView())
  return true
}

export function deleteTableRowAt(editor: Editor, rowPos: number): boolean {
  const { state, view } = editor
  if (rowPos < 0 || rowPos >= state.doc.content.size) return false
  const resolved = state.doc.resolve(rowPos)
  const table = resolved.parent
  const row = state.doc.nodeAt(rowPos)
  if (!row || row.type.name !== 'tableRow' || table.type.name !== 'table') return false

  if (table.childCount <= 1) {
    const tablePos = resolved.before()
    const tr = state.tr.delete(tablePos, tablePos + table.nodeSize)
    view.dispatch(tr.scrollIntoView())
    return true
  }

  const tr = state.tr.delete(rowPos, rowPos + row.nodeSize)
  view.dispatch(tr.scrollIntoView())
  return true
}

export interface OutlineBlockItem {
  pos: number
  index: number
  type: string
  badge: string
  label: string
  depth: 0 | 1
  parentPos: number
  columnIndex?: number
}

const OUTLINE_TYPE_BADGES: Record<string, string> = {
  heading: 'H',
  paragraph: 'P',
  boxBlock: 'Box',
  columnsBlock: 'Cột',
  table: 'Bảng',
  bulletList: 'List',
  orderedList: 'List',
  skillBarBlock: 'Skill',
  badgeListBlock: 'Tags',
  linkButtonBlock: 'CTA',
  horizontalRule: 'Line',
  image: 'Ảnh',
}

function buildOutlineLabel(node: ProseMirrorNode, badge: string): string {
  const type = node.type.name
  const rawText = node.textContent.replace(/\s+/g, ' ').trim()
  let label = rawText
  if (!label) {
    if (type === 'skillBarBlock') label = String(node.attrs?.label || 'Skill bar')
    else if (type === 'badgeListBlock') label = Array.isArray(node.attrs?.items) ? node.attrs.items.slice(0, 4).join(', ') : 'Tags'
    else if (type === 'linkButtonBlock') label = Array.isArray(node.attrs?.items) ? node.attrs.items.map((i: { label?: string }) => i.label).filter(Boolean).join(', ') : 'Links'
    else if (type === 'horizontalRule') label = 'Đường kẻ ngang'
    else if (type === 'image') label = String(node.attrs?.alt || 'Hình ảnh')
    else label = `(${badge})`
  }
  if (label.length > 44) label = `${label.slice(0, 41)}…`
  return label
}

export function getDocumentOutline(editor: Editor): OutlineBlockItem[] {
  const items: OutlineBlockItem[] = []
  editor.state.doc.forEach((node, offset, index) => {
    const type = node.type.name
    const badge = OUTLINE_TYPE_BADGES[type] || type
    items.push({
      pos: offset,
      index,
      type,
      badge,
      label: buildOutlineLabel(node, badge),
      depth: 0,
      parentPos: -1,
    })

    if (type === 'columnsBlock') {
      node.forEach((cell, cellOffset, colIdx) => {
        if (cell.type.name !== 'columnCell') return
        const cellPos = offset + 1 + cellOffset
        cell.forEach((child, childOffset, childIdx) => {
          const childType = child.type.name
          const childBadge = OUTLINE_TYPE_BADGES[childType] || childType
          items.push({
            pos: cellPos + 1 + childOffset,
            index: childIdx,
            type: childType,
            badge: childBadge,
            label: buildOutlineLabel(child, childBadge),
            depth: 1,
            parentPos: cellPos,
            columnIndex: colIdx,
          })
        })
      })
    }
  })
  return items
}

const SELECTABLE_PARENT_TYPES = new Set(['doc', 'columnCell'])

export interface SelectableBlockRef {
  pos: number
  endPos: number
  node: ProseMirrorNode
  parentPos: number
  parentDepth: number
  parentType: string
  indexInParent: number
}

export function resolveSelectableBlock(doc: ProseMirrorNode, pos: number): SelectableBlockRef | null {
  if (doc.content.size === 0) return null
  const clamped = Math.max(0, Math.min(pos, doc.content.size))
  const $pos = doc.resolve(clamped)

  const nodeAtPos = doc.nodeAt(clamped)
  if (nodeAtPos && SELECTABLE_PARENT_TYPES.has($pos.parent.type.name)) {
    return {
      pos: clamped,
      endPos: clamped + nodeAtPos.nodeSize,
      node: nodeAtPos,
      parentPos: $pos.depth === 0 ? -1 : $pos.before($pos.depth),
      parentDepth: $pos.depth,
      parentType: $pos.parent.type.name,
      indexInParent: $pos.index($pos.depth),
    }
  }

  for (let d = $pos.depth; d >= 1; d--) {
    const parentNode = $pos.node(d - 1)
    if (SELECTABLE_PARENT_TYPES.has(parentNode.type.name)) {
      const blockPos = $pos.before(d)
      const blockNode = doc.nodeAt(blockPos)
      if (!blockNode) continue
      return {
        pos: blockPos,
        endPos: blockPos + blockNode.nodeSize,
        node: blockNode,
        parentPos: d - 1 === 0 ? -1 : $pos.before(d - 1),
        parentDepth: d - 1,
        parentType: parentNode.type.name,
        indexInParent: $pos.index(d - 1),
      }
    }
  }

  if (clamped === doc.content.size && clamped > 0) {
    return resolveSelectableBlock(doc, clamped - 1)
  }

  return null
}

function resolveTopLevelBlockPos(doc: ProseMirrorNode, pos: number): number | null {
  if (doc.content.size === 0) return null
  const clamped = Math.max(0, Math.min(pos, doc.content.size))
  const $pos = doc.resolve(clamped)
  if ($pos.depth >= 1) return $pos.before(1)
  return doc.nodeAt(clamped) ? clamped : null
}

export function getCursorBlockPos(editor: Editor): number | null {
  return resolveSelectableBlock(editor.state.doc, editor.state.selection.from)?.pos ?? null
}

function refreshMultiSelectDecorations(editor?: Editor | null) {
  if (!editor || editor.isDestroyed) return
  try {
    const tr = editor.state.tr.setMeta(MULTI_SELECT_META, true).setMeta('addToHistory', false)
    editor.view.dispatch(tr)
  } catch {
    // ignore if view is unmounted
  }
}

export function setMultiSelectPreviewAction(
  editor: Editor | null | undefined,
  action: 'none' | 'merge' | 'unwrap',
) {
  if (multiSelectPreviewAction.value === action) return
  multiSelectPreviewAction.value = action
  refreshMultiSelectDecorations(editor)
}

export function clearMultiSelection(editor?: Editor | null) {
  const hadSelection = multiSelectedPositions.value.length > 0 || multiSelectPreviewAction.value !== 'none'
  multiSelectedPositions.value = []
  multiSelectAnchorPos.value = null
  multiSelectPreviewAction.value = 'none'
  if (hadSelection) {
    refreshMultiSelectDecorations(editor)
  }
}

export function setMultiSelection(editor: Editor, positions: number[], anchorPos?: number | null) {
  const doc = editor.state.doc
  const resolved: SelectableBlockRef[] = []
  const seen = new Set<number>()

  for (const raw of positions) {
    const block = resolveSelectableBlock(doc, raw)
    if (block && !seen.has(block.pos)) {
      seen.add(block.pos)
      resolved.push(block)
    }
  }

  resolved.sort((a, b) => a.pos - b.pos)

  // Drop inner blocks if an enclosing ancestor block is also selected
  const filtered: SelectableBlockRef[] = []
  for (const item of resolved) {
    const enclosedByPrev = filtered.some((prev) => item.pos >= prev.pos && item.endPos <= prev.endPos)
    if (!enclosedByPrev) {
      filtered.push(item)
    }
  }

  multiSelectedPositions.value = filtered.map((item) => item.pos)
  if (typeof anchorPos === 'number') {
    const resolvedAnchor = resolveSelectableBlock(doc, anchorPos)
    multiSelectAnchorPos.value = resolvedAnchor ? resolvedAnchor.pos : (filtered[0]?.pos ?? null)
  } else if (anchorPos === null) {
    multiSelectAnchorPos.value = null
  } else {
    multiSelectAnchorPos.value = filtered[0]?.pos ?? null
  }
  multiSelectPreviewAction.value = 'none'
  refreshMultiSelectDecorations(editor)
}

export function selectSingleBlock(editor: Editor, pos: number) {
  setMultiSelection(editor, [pos], pos)
}

export function toggleBlockSelection(editor: Editor, pos: number) {
  const doc = editor.state.doc
  const block = resolveSelectableBlock(doc, pos)
  if (!block) return

  const current = multiSelectedPositions.value
  if (current.includes(block.pos)) {
    const remaining = current.filter((p) => p !== block.pos)
    const nextAnchor = multiSelectAnchorPos.value === block.pos
      ? (remaining[remaining.length - 1] ?? null)
      : multiSelectAnchorPos.value
    setMultiSelection(editor, remaining, nextAnchor)
    return
  }

  // Remove any existing selections that overlap (ancestor or descendant of `block`)
  const nonOverlapping = current.filter((existingPos) => {
    const existing = resolveSelectableBlock(doc, existingPos)
    if (!existing) return false
    const overlaps =
      (existing.pos >= block.pos && existing.endPos <= block.endPos) ||
      (block.pos >= existing.pos && block.endPos <= existing.endPos)
    return !overlaps
  })

  setMultiSelection(editor, [...nonOverlapping, block.pos], block.pos)
}

export function selectBlockRange(editor: Editor, fromPos: number, toPos: number) {
  const doc = editor.state.doc
  const a = resolveSelectableBlock(doc, fromPos)
  const b = resolveSelectableBlock(doc, toPos)
  if (!b) return
  if (!a) {
    selectSingleBlock(editor, b.pos)
    return
  }

  if (a.parentPos === b.parentPos) {
    const parentNode = a.parentPos === -1 ? doc : doc.nodeAt(a.parentPos)
    if (!parentNode) {
      selectSingleBlock(editor, b.pos)
      return
    }
    const startIdx = Math.min(a.indexInParent, b.indexInParent)
    const endIdx = Math.max(a.indexInParent, b.indexInParent)
    const childStartBase = a.parentPos === -1 ? 0 : a.parentPos + 1
    const rangePositions: number[] = []

    parentNode.forEach((_, offset, idx) => {
      if (idx >= startIdx && idx <= endIdx) {
        rangePositions.push(childStartBase + offset)
      }
    })
    setMultiSelection(editor, rangePositions, a.pos)
    return
  }

  // If blocks are in different containers (e.g. one inside columnsBlock, one at doc level),
  // promote to doc level only when their top-level ancestors are distinct siblings.
  const topA = resolveTopLevelBlockPos(doc, a.pos)
  const topB = resolveTopLevelBlockPos(doc, b.pos)
  if (topA !== null && topB !== null && topA !== topB) {
    const refA = resolveSelectableBlock(doc, topA)
    const refB = resolveSelectableBlock(doc, topB)
    if (refA && refB && refA.parentPos === -1 && refB.parentPos === -1) {
      const startIdx = Math.min(refA.indexInParent, refB.indexInParent)
      const endIdx = Math.max(refA.indexInParent, refB.indexInParent)
      const rangePositions: number[] = []
      doc.forEach((_, offset, idx) => {
        if (idx >= startIdx && idx <= endIdx) {
          rangePositions.push(offset)
        }
      })
      setMultiSelection(editor, rangePositions, refA.pos)
      return
    }
  }

  selectSingleBlock(editor, b.pos)
}

export function stepMultiSelection(editor: Editor, direction: -1 | 1): boolean {
  const doc = editor.state.doc
  const current = multiSelectedPositions.value
  if (!current.length) return false

  const anchor = resolveSelectableBlock(doc, multiSelectAnchorPos.value ?? current[0]!)
  if (!anchor) return false

  const parentNode = anchor.parentPos === -1 ? doc : doc.nodeAt(anchor.parentPos)
  if (!parentNode) return false

  const first = resolveSelectableBlock(doc, current[0]!)
  const last = resolveSelectableBlock(doc, current[current.length - 1]!)
  if (!first || !last || first.parentPos !== anchor.parentPos || last.parentPos !== anchor.parentPos) {
    return false
  }

  // Determine the moving edge opposite the anchor
  const activeEdge = anchor.indexInParent === first.indexInParent ? last : first
  const targetIdx = Math.max(0, Math.min(parentNode.childCount - 1, activeEdge.indexInParent + direction))
  if (targetIdx === activeEdge.indexInParent) return false

  const childStartBase = anchor.parentPos === -1 ? 0 : anchor.parentPos + 1
  let targetPos: number | null = null
  parentNode.forEach((_, offset, idx) => {
    if (idx === targetIdx) {
      targetPos = childStartBase + offset
    }
  })
  if (targetPos === null) return false

  selectBlockRange(editor, anchor.pos, targetPos)
  return true
}

export function isBlockPosSelected(pos: number | undefined): boolean {
  return typeof pos === 'number' && multiSelectedPositions.value.includes(pos)
}

export function handleBlockSelectInteraction(
  editor: Editor,
  pos: number,
  event: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean },
) {
  if (event.shiftKey) {
    const anchor = multiSelectAnchorPos.value ?? multiSelectedPositions.value[0] ?? getCursorBlockPos(editor)
    if (anchor !== null) {
      selectBlockRange(editor, anchor, pos)
    } else {
      selectSingleBlock(editor, pos)
    }
    return
  }

  if (event.ctrlKey || event.metaKey || multiSelectedPositions.value.length > 0) {
    toggleBlockSelection(editor, pos)
    return
  }

  selectSingleBlock(editor, pos)
}

export interface MultiSelectionInfo {
  count: number
  positions: number[]
  nodes: SelectableBlockRef[]
  sameParent: boolean
  parentPos: number
  parentType: string
  isContiguous: boolean
  hasBoxBlock: boolean
  boxCount: number
  allBoxBlocks: boolean
  canWrapOrMerge: boolean
  mergeMode: 'wrap' | 'merge'
  canUnwrap: boolean
  canColumns: boolean
  disabledMergeReasonVi: string
  disabledMergeReasonEn: string
}

export function analyzeMultiSelection(editor: Editor | null): MultiSelectionInfo {
  if (!editor || editor.isDestroyed || multiSelectedPositions.value.length === 0) {
    return {
      count: 0,
      positions: [],
      nodes: [],
      sameParent: true,
      parentPos: -1,
      parentType: 'doc',
      isContiguous: false,
      hasBoxBlock: false,
      boxCount: 0,
      allBoxBlocks: false,
      canWrapOrMerge: false,
      mergeMode: 'wrap',
      canUnwrap: false,
      canColumns: false,
      disabledMergeReasonVi: '',
      disabledMergeReasonEn: '',
    }
  }

  const doc = editor.state.doc
  const nodes: SelectableBlockRef[] = []
  const seen = new Set<number>()

  for (const pos of multiSelectedPositions.value) {
    const resolved = resolveSelectableBlock(doc, pos)
    if (resolved && !seen.has(resolved.pos)) {
      seen.add(resolved.pos)
      nodes.push(resolved)
    }
  }
  nodes.sort((a, b) => a.pos - b.pos)

  const count = nodes.length
  if (count === 0) {
    return {
      count: 0,
      positions: [],
      nodes: [],
      sameParent: true,
      parentPos: -1,
      parentType: 'doc',
      isContiguous: false,
      hasBoxBlock: false,
      boxCount: 0,
      allBoxBlocks: false,
      canWrapOrMerge: false,
      mergeMode: 'wrap',
      canUnwrap: false,
      canColumns: false,
      disabledMergeReasonVi: '',
      disabledMergeReasonEn: '',
    }
  }

  const first = nodes[0]!
  const sameParent = nodes.every((n) => n.parentPos === first.parentPos)
  let isContiguous = sameParent
  if (sameParent) {
    for (let i = 0; i < nodes.length - 1; i++) {
      if (nodes[i]!.indexInParent + 1 !== nodes[i + 1]!.indexInParent) {
        isContiguous = false
        break
      }
    }
  }

  const boxCount = nodes.filter((n) => n.node.type.name === 'boxBlock').length
  const hasBoxBlock = boxCount > 0
  const allBoxBlocks = boxCount === count
  const canWrapOrMerge = count >= 1 && sameParent && isContiguous && !(count === 1 && allBoxBlocks)
  const mergeMode: 'wrap' | 'merge' = hasBoxBlock && count >= 2 ? 'merge' : 'wrap'
  const canUnwrap = boxCount >= 1
  const canColumns = count >= 2 && count <= 4 && sameParent && isContiguous && first.parentType !== 'columnCell'

  let disabledMergeReasonVi = ''
  let disabledMergeReasonEn = ''
  if (count === 1 && allBoxBlocks) {
    disabledMergeReasonVi = 'Khối này đã là một khung'
    disabledMergeReasonEn = 'This block is already a frame'
  } else if (!sameParent) {
    disabledMergeReasonVi = 'Chỉ gộp được các khối trong cùng một cột hoặc cùng trang'
    disabledMergeReasonEn = 'Only blocks inside the same column or page can be merged'
  } else if (!isContiguous) {
    disabledMergeReasonVi = 'Chỉ gộp được các khối nằm liên tiếp nhau'
    disabledMergeReasonEn = 'Only contiguous blocks can be merged'
  }

  return {
    count,
    positions: nodes.map((n) => n.pos),
    nodes,
    sameParent,
    parentPos: first.parentPos,
    parentType: first.parentType,
    isContiguous,
    hasBoxBlock,
    boxCount,
    allBoxBlocks,
    canWrapOrMerge,
    mergeMode,
    canUnwrap,
    canColumns,
    disabledMergeReasonVi,
    disabledMergeReasonEn,
  }
}

const DEFAULT_WRAP_BOX_ATTRS = {
  bgColor: '#ffffff',
  textColor: '',
  borderColor: '#e4e4e7',
  borderWidth: 1,
  borderSide: 'all',
  radius: 12,
  shadow: 'none',
  paddingX: 16,
  paddingY: 14,
  marginTop: 0,
  marginBottom: 14,
  widthPct: 100,
  align: 'left',
} as const

const PLAIN_WRAP_BOX_ATTRS = {
  bgColor: 'transparent',
  textColor: '',
  borderColor: '#e4e4e7',
  borderWidth: 0,
  borderSide: 'all',
  radius: 10,
  shadow: 'none',
  paddingX: 6,
  paddingY: 6,
  marginTop: 0,
  marginBottom: 12,
  widthPct: 100,
  align: 'left',
} as const

function isDarkBoxAttrs(attrs: Record<string, unknown> | null | undefined): boolean {
  if (!attrs) return false
  const hex = normalizeHex(String(attrs.bgColor || ''))
  return !!hex && isDarkColor(hex)
}

function sanitizeLightTextInNode(node: ProseMirrorNode, schema: Schema): ProseMirrorNode {
  if (node.isText) {
    let changed = false
    const nextMarks: Mark[] = []
    for (const mark of node.marks) {
      if (mark.type.name === 'textStyle' && mark.attrs?.color) {
        const hex = normalizeHex(String(mark.attrs.color))
        if (hex && relativeLuminance(hex) > 0.72) {
          changed = true
          const nextAttrs = { ...mark.attrs, color: null }
          const hasOtherAttrs = Object.values(nextAttrs).some((v) => v !== null && v !== undefined && v !== '')
          if (hasOtherAttrs) {
            nextMarks.push(mark.type.create(nextAttrs))
          }
          continue
        }
      }
      nextMarks.push(mark)
    }
    return changed ? node.mark(nextMarks) : node
  }

  if (node.isLeaf || node.content.size === 0) {
    return node
  }

  const sanitizedContent = sanitizeLightTextInFragment(node.content, schema)
  return sanitizedContent === node.content ? node : node.copy(sanitizedContent)
}

function sanitizeLightTextInFragment(fragment: Fragment, schema: Schema): Fragment {
  let changed = false
  const nextChildren: ProseMirrorNode[] = []
  for (let i = 0; i < fragment.childCount; i++) {
    const child = fragment.child(i)
    const sanitized = sanitizeLightTextInNode(child, schema)
    if (sanitized !== child) changed = true
    nextChildren.push(sanitized)
  }
  return changed ? Fragment.fromArray(nextChildren) : fragment
}

export function mergeOrWrapSelectedBlocks(
  editor: Editor,
  styleVariant: 'card' | 'plain' = 'card',
): boolean {
  const info = analyzeMultiSelection(editor)
  if (!info.canWrapOrMerge) return false

  const { state, view } = editor
  const boxType = state.schema.nodes.boxBlock
  if (!boxType) return false

  const firstBox = info.nodes.find((n) => n.node.type.name === 'boxBlock')?.node
  const targetAttrs: Record<string, unknown> = firstBox
    ? { ...firstBox.attrs }
    : styleVariant === 'plain'
      ? { ...PLAIN_WRAP_BOX_ATTRS }
      : { ...DEFAULT_WRAP_BOX_ATTRS }
  const targetIsDark = isDarkBoxAttrs(targetAttrs)

  const mergedChildren: ProseMirrorNode[] = []
  for (const item of info.nodes) {
    if (item.node.type.name === 'boxBlock') {
      const innerFragment = isDarkBoxAttrs(item.node.attrs) && !targetIsDark
        ? sanitizeLightTextInFragment(item.node.content, state.schema)
        : item.node.content
      for (let i = 0; i < innerFragment.childCount; i++) {
        mergedChildren.push(innerFragment.child(i))
      }
    } else {
      mergedChildren.push(item.node)
    }
  }

  if (mergedChildren.length === 0) return false

  const first = info.nodes[0]!
  const last = info.nodes[info.nodes.length - 1]!

  try {
    const newBox = boxType.create(targetAttrs, Fragment.fromArray(mergedChildren))
    const tr = state.tr.replaceWith(first.pos, last.endPos, newBox)
    view.dispatch(tr.scrollIntoView())
    clearMultiSelection(editor)
    return true
  } catch {
    return false
  }
}

export function unwrapSelectedBoxes(editor: Editor): boolean {
  const info = analyzeMultiSelection(editor)
  const boxes = info.nodes.filter((n) => n.node.type.name === 'boxBlock')
  if (boxes.length === 0) {
    return unwrapBoxNode(editor)
  }

  const { state, view } = editor
  const sortedDesc = [...boxes].sort((a, b) => b.pos - a.pos)

  try {
    const tr = state.tr
    for (const item of sortedDesc) {
      if (item.node.childCount === 0) continue
      const replacement = isDarkBoxAttrs(item.node.attrs)
        ? sanitizeLightTextInFragment(item.node.content, state.schema)
        : item.node.content
      tr.replaceWith(item.pos, item.endPos, replacement)
    }
    view.dispatch(tr.scrollIntoView())
    clearMultiSelection(editor)
    return true
  } catch {
    return false
  }
}

export function deleteSelectedBlocks(editor: Editor): boolean {
  const info = analyzeMultiSelection(editor)
  if (info.count === 0) return false

  const { state, view } = editor
  const paragraphType = state.schema.nodes.paragraph
  const sortedDesc = [...info.nodes].sort((a, b) => b.pos - a.pos)

  try {
    const tr = state.tr
    for (const item of sortedDesc) {
      const $pos = tr.doc.resolve(item.pos)
      const parent = $pos.parent
      if (parent.childCount <= 1 && paragraphType) {
        tr.replaceWith(item.pos, item.endPos, paragraphType.create())
      } else {
        tr.delete(item.pos, item.endPos)
      }
    }
    view.dispatch(tr.scrollIntoView())
    clearMultiSelection(editor)
    return true
  } catch {
    return false
  }
}

export function convertSelectedToColumns(editor: Editor): boolean {
  const info = analyzeMultiSelection(editor)
  if (!info.canColumns) return false

  const { state, view } = editor
  const columnsType = state.schema.nodes.columnsBlock
  const cellType = state.schema.nodes.columnCell
  if (!columnsType || !cellType) return false

  const count = info.nodes.length
  const base = Math.floor(100 / count)
  const widths = Array.from({ length: count }, (_, idx) => (idx === count - 1 ? 100 - base * (count - 1) : base))

  try {
    const cells = info.nodes.map((item) => {
      if (item.node.type.name === 'boxBlock') {
        const a = item.node.attrs as Record<string, unknown>
        return cellType.create(
          {
            bgColor: a.bgColor || 'transparent',
            textColor: a.textColor || '',
            borderColor: Number(a.borderWidth || 0) > 0 ? (a.borderColor || '#e4e4e7') : 'transparent',
            paddingX: Number(a.paddingX ?? 12),
            paddingY: Number(a.paddingY ?? 12),
            radius: Number(a.radius ?? 10),
          },
          item.node.content,
        )
      }
      return cellType.create(
        {
          bgColor: 'transparent',
          textColor: '',
          borderColor: 'transparent',
          paddingX: 8,
          paddingY: 8,
          radius: 10,
        },
        Fragment.from(item.node),
      )
    })

    const first = info.nodes[0]!
    const last = info.nodes[info.nodes.length - 1]!
    const columnsNode = columnsType.create(
      {
        widths,
        gap: 16,
        marginTop: 0,
        marginBottom: 16,
        stackMobile: true,
      },
      cells,
    )

    const tr = state.tr.replaceWith(first.pos, last.endPos, columnsNode)
    view.dispatch(tr.scrollIntoView())
    clearMultiSelection(editor)
    return true
  } catch {
    return false
  }
}

export function wrapSelectionInBox(editor: Editor): boolean {
  if (multiSelectedPositions.value.length > 0) {
    return mergeOrWrapSelectedBlocks(editor, 'card')
  }

  const { state, view } = editor
  const boxType = state.schema.nodes.boxBlock
  if (!boxType) return false

  let range = state.selection.$from.blockRange(state.selection.$to)
  if (!range) return false

  const containerParents = new Set(['doc', 'boxBlock', 'columnCell'])
  if (!containerParents.has(range.parent.type.name)) {
    const $from = state.selection.$from
    const $to = state.selection.$to
    for (let d = range.depth - 1; d >= 0; d--) {
      if (containerParents.has($from.node(d).type.name)) {
        const startPos = $from.before(d + 1)
        const endPos = Math.min(state.doc.content.size, $to.after(Math.min($to.depth, d + 1)))
        range = state.doc.resolve(startPos).blockRange(state.doc.resolve(Math.max(startPos, endPos - 1))) ?? range
        break
      }
    }
  }

  try {
    const tr = state.tr.wrap(range, [
      {
        type: boxType,
        attrs: { ...DEFAULT_WRAP_BOX_ATTRS },
      },
    ])
    view.dispatch(tr.scrollIntoView())
    return true
  } catch {
    return false
  }
}

export function unwrapBoxNode(editor: Editor, explicitPos?: number): boolean {
  const { state, view } = editor
  let targetPos: number | null = null

  if (typeof explicitPos === 'number' && explicitPos >= 0 && explicitPos < state.doc.content.size) {
    const candidate = state.doc.nodeAt(explicitPos)
    if (candidate?.type.name === 'boxBlock') {
      targetPos = explicitPos
    }
  }

  if (targetPos === null) {
    const $from = state.selection.$from
    for (let d = $from.depth; d >= 1; d--) {
      if ($from.node(d).type.name === 'boxBlock') {
        targetPos = $from.before(d)
        break
      }
    }
  }

  if (targetPos === null) return false
  const boxNode = state.doc.nodeAt(targetPos)
  if (!boxNode || boxNode.type.name !== 'boxBlock' || boxNode.childCount === 0) return false

  try {
    const replacement = isDarkBoxAttrs(boxNode.attrs)
      ? sanitizeLightTextInFragment(boxNode.content, state.schema)
      : boxNode.content
    const tr = state.tr.replaceWith(targetPos, targetPos + boxNode.nodeSize, replacement)
    view.dispatch(tr.scrollIntoView())
    if (selectedBlockPos.value === targetPos) selectedBlockPos.value = null
    return true
  } catch {
    return false
  }
}

export function reorderTopLevelBlock(editor: Editor, fromIndex: number, toIndex: number): boolean {
  const { state, view } = editor
  const doc = state.doc
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= doc.childCount ||
    toIndex >= doc.childCount
  ) {
    return false
  }

  let fromPos = 0
  for (let i = 0; i < fromIndex; i++) {
    fromPos += doc.child(i).nodeSize
  }
  const movingNode = doc.child(fromIndex)

  const tr = state.tr.delete(fromPos, fromPos + movingNode.nodeSize)
  const postDeleteDoc = tr.doc

  let insertPos = 0
  const clampedTarget = Math.max(0, Math.min(toIndex, postDeleteDoc.childCount))
  for (let i = 0; i < clampedTarget; i++) {
    insertPos += postDeleteDoc.child(i).nodeSize
  }

  tr.insert(insertPos, movingNode)
  view.dispatch(tr.scrollIntoView())
  return true
}
