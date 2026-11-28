import { computed, nextTick, ref } from 'vue'
import { useCanvasLayout } from '@/composables/useCanvasLayout'
import { DEFAULT_NODE_TREE } from '@/data/defaultNodes'
import { getSectionPreset, type PresetNode } from '@/data/sectionPresets'
import { nodeApi } from '@/services/nodeApi'
import type { BlockChanges, BlockState, CanvasDevice, ContentNode, NodeAttrs, NodeReorderItem, SaveNodePayload } from '@/types/node'
import { computeAccentRecolorUpdates } from '@/utils/pageTheme'

const nodesTree = ref<ContentNode[]>(structuredClone(DEFAULT_NODE_TREE))
const currentPageId = ref<string | null>(null)
const editMode = ref(false)
const nodesLoading = ref(false)
const nodesLoaded = ref(false)
const nodesError = ref<string | null>(null)
const canvasNodeId = ref<string | null>(null)
const draggedNodeId = ref<string | null>(null)
const dragPointer = ref<{ x: number; y: number } | null>(null)
const dropTarget = ref<{ id: string; placement: NodePlacement; edge: string } | null>(null)
const autoEditNodeId = ref<string | null>(null)
const resizingNodeId = ref<string | null>(null)
const gridResizePreview = ref<{ id: string; colWidths: number[] } | null>(null)
const activeTextId = ref<string | null>(null)
const visualSaving = ref(false)
const visualError = ref('')
const visualSaved = ref(false)
const undoStack = ref<BlockChanges[]>([])
const redoStack = ref<BlockChanges[]>([])
const workspacePanel = ref<'layers' | 'inspector' | null>(null)
const inspectorDraft = ref<{ id: string; attrs: NodeAttrs } | null>(null)
let historyIds: Set<string> | null = null
let activeTextSaver: { nodeId: string; save: () => Promise<boolean> } | null = null
let activeTextFlush: Promise<boolean> | null = null

/** The block that is being edited inline registers (or clears, with null) how to save + close its editor. */
function registerActiveTextSaver(nodeId: string, save: (() => Promise<boolean>) | null) {
  if (save) activeTextSaver = { nodeId, save }
  else if (activeTextSaver?.nodeId === nodeId) activeTextSaver = null
}

/** Auto-saves any inline text edit and exits text editing. Resolves false when saving failed (editor stays open). */
async function flushActiveTextSave(): Promise<boolean> {
  if (activeTextFlush) return activeTextFlush
  const id = activeTextId.value
  if (!id) return true
  const saver = activeTextSaver
  if (!saver || saver.nodeId !== id) {
    activeTextId.value = null
    return true
  }
  const run = saver.save().catch(() => false)
  activeTextFlush = run
  try {
    return await run
  } finally {
    if (activeTextFlush === run) activeTextFlush = null
  }
}

function newNodeId(): string {
  const random = crypto.getRandomValues(new Uint32Array(3))
  return `node-${Array.from(random, (value) => value.toString(36)).join('-')}`
}

interface InspectorSession {
  nodeId: string
  device: CanvasDevice
  before: BlockState
  draft: NodeAttrs
  isGrid: boolean
  revision: number
}

let inspectorSession: InspectorSession | null = null
let inspectorTimer: ReturnType<typeof setTimeout> | null = null
let inspectorFlushPromise: Promise<boolean> | null = null
let inspectorRevision = 0

export type NodePlacement = 'before' | 'after' | 'inside' | 'row-before' | 'row-after'

export const MAX_AUTO_ROW_COLS = 4

export function normalizeColWidths(cols: number, raw?: unknown): number[] {
  const count = Math.max(1, Math.round(cols) || 1)
  if (Array.isArray(raw) && raw.length === count) {
    const nums = raw.map((v) => Number(v))
    if (nums.every((n) => Number.isFinite(n) && n > 0)) {
      const total = nums.reduce((a, b) => a + b, 0)
      if (total > 0) {
        const scaled = nums.map((n) => Math.round((n / total) * 1000) / 10)
        const diff = Math.round((100 - scaled.reduce((a, b) => a + b, 0)) * 10) / 10
        scaled[scaled.length - 1] = Math.round(((scaled[scaled.length - 1] ?? 0) + diff) * 10) / 10
        return scaled
      }
    }
  }
  const base = Math.round((1000 / count)) / 10
  const list = Array.from({ length: count }, () => base)
  const diff = Math.round((100 - base * count) * 10) / 10
  list[list.length - 1] = Math.round(((list[list.length - 1] ?? 0) + diff) * 10) / 10
  return list
}

function withUpdatedGridCols(attrs: NodeAttrs, cols: number): NodeAttrs {
  const next = JSON.parse(JSON.stringify(attrs)) as NodeAttrs
  next.cols = cols
  delete next.colWidths
  if (next.responsive) {
    for (const key of ['tablet', 'phone'] as const) {
      if (next.responsive[key]) delete next.responsive[key]!.colWidths
    }
  }
  return next
}

export function isPlainRowGrid(node: ContentNode | null | undefined): node is ContentNode {
  if (!node || node.tag !== 'grid') return false
  const a = node.attrs
  return !a.bgColor && !a.borderColor && !a.borderWidth && !a.shadow && !a.minHeight && !a.anchor
}

export function isSingleRowGrid(node: ContentNode | null | undefined): node is ContentNode {
  if (!node || node.tag !== 'grid') return false
  const cols = Math.max(1, Number(node.attrs.cols) || 2)
  if (node.children.some((child) => Number(child.attrs.colStart) > 0)) return false
  const totalSpan = node.children.reduce((sum, child) => sum + Math.max(1, Number(child.attrs.colSpan) || 1), 0)
  return node.children.length === 0 || totalSpan <= cols
}

function cleanGridItemAttrs(attrs: NodeAttrs, clearSpan = false): NodeAttrs {
  const next = JSON.parse(JSON.stringify(attrs)) as NodeAttrs
  delete next.colStart
  if (clearSpan) delete next.colSpan
  if (next.responsive) {
    for (const key of ['tablet', 'phone'] as const) {
      const variant = next.responsive[key]
      if (!variant) continue
      delete variant.colStart
      if (clearSpan) delete variant.colSpan
      if (!Object.keys(variant).length) delete next.responsive[key]
    }
    if (!Object.keys(next.responsive).length) delete next.responsive
  }
  return next
}

function cleanIntoRowAttrs(attrs: NodeAttrs): NodeAttrs {
  const next = cleanGridItemAttrs(attrs, true)
  delete next.blockWidth
  delete next.blockOffset
  if (next.responsive) {
    for (const key of ['tablet', 'phone'] as const) {
      const variant = next.responsive[key]
      if (!variant) continue
      delete variant.blockWidth
      delete variant.blockOffset
      if (!Object.keys(variant).length) delete next.responsive[key]
    }
    if (!Object.keys(next.responsive).length) delete next.responsive
  }
  return next
}

function createChangeBuilder() {
  const expectedMap = new Map<string, BlockState>()
  const replacementMap = new Map<string, BlockState | null>()

  function touchExisting(node: ContentNode) {
    if (!expectedMap.has(node.id)) {
      expectedMap.set(node.id, blockState(node))
    }
  }

  function current(node: ContentNode): BlockState {
    const draft = replacementMap.get(node.id)
    return draft ?? blockState(node)
  }

  function putNode(node: ContentNode, next: BlockState) {
    touchExisting(node)
    replacementMap.set(node.id, next)
  }

  function createNew(next: BlockState) {
    replacementMap.set(next.id, next)
  }

  function removeExisting(node: ContentNode) {
    touchExisting(node)
    replacementMap.set(node.id, null)
  }

  function trackedIds(): string[] {
    return [...new Set([...expectedMap.keys(), ...replacementMap.keys()])]
  }

  function build(): BlockChanges | null {
    const expected: BlockState[] = []
    const replacement: BlockState[] = []
    for (const [id, next] of replacementMap) {
      const prev = expectedMap.get(id)
      if (prev && next && JSON.stringify(prev) === JSON.stringify(next)) continue
      if (prev) expected.push(prev)
      if (next) replacement.push(next)
    }
    return expected.length || replacement.length ? { expected, replacement } : null
  }

  return { current, putNode, createNew, removeExisting, trackedIds, build }
}

function flattenTree(tree: ContentNode[]): ContentNode[] {
  const result: ContentNode[] = []
  function walk(list: ContentNode[]) {
    for (const item of list) {
      result.push(item)
      if (item.children?.length) {
        walk(item.children)
      }
    }
  }
  walk(tree)
  return result
}

function findNodeById(tree: ContentNode[], id: string | null): ContentNode | null {
  if (!id) return null
  for (const node of tree) {
    if (node.id === id) return node
    if (node.children?.length) {
      const found = findNodeById(node.children, id)
      if (found) return found
    }
  }
  return null
}

function findSiblings(tree: ContentNode[], parentId: string | null): ContentNode[] {
  if (!parentId) return tree
  const parent = findNodeById(tree, parentId)
  return parent ? parent.children : []
}

const flatNodes = computed(() => flattenTree(nodesTree.value))
const nodesById = computed(() => new Map(flatNodes.value.map((node) => [node.id, node])))

function blockState({ children: _children, ...node }: ContentNode): BlockState {
  return JSON.parse(JSON.stringify(node)) as BlockState
}

function trackHistory(ids: Iterable<string>) {
  for (const id of ids) historyIds?.add(id)
}

function clearHistory() {
  undoStack.value = []
  redoStack.value = []
  visualSaved.value = false
}

export function useNodes() {
  const { saveDeviceAttrs } = useCanvasLayout()

  function requirePageId(): string {
    if (!currentPageId.value) {
      throw new Error('No active page selected')
    }
    return currentPageId.value
  }

  function resetEditorSessionState() {
    discardInspectorDraft()
    clearHistory()
    canvasNodeId.value = null
    activeTextId.value = null
    activeTextSaver = null
    autoEditNodeId.value = null
    resizingNodeId.value = null
    gridResizePreview.value = null
    draggedNodeId.value = null
    dropTarget.value = null
    workspacePanel.value = null
    visualError.value = ''
  }

  function setPublicNodes(nodes: ContentNode[], pageId: string | null) {
    resetEditorSessionState()
    editMode.value = false
    currentPageId.value = pageId
    nodesTree.value = Array.isArray(nodes) ? nodes : []
    nodesLoaded.value = true
    nodesError.value = null
  }

  async function loadPageNodes(pageId: string) {
    resetEditorSessionState()
    currentPageId.value = pageId
    nodesLoading.value = true
    nodesError.value = null
    try {
      const tree = await nodeApi.getPageTree(pageId)
      nodesTree.value = Array.isArray(tree) ? tree : []
      nodesLoaded.value = true
    } catch (err) {
      nodesError.value = err instanceof Error ? err.message : 'Failed to load nodes'
      throw err
    } finally {
      nodesLoading.value = false
    }
  }

  async function reloadNodes() {
    const pageId = requirePageId()
    await loadPageNodes(pageId)
  }

  async function createNode(payload: SaveNodePayload): Promise<ContentNode> {
    const pageId = requirePageId()
    const created = await nodeApi.createNode(pageId, payload)
    await reloadNodes()
    canvasNodeId.value = created.id
    clearHistory()
    return created
  }

  async function updateNode(id: string, payload: SaveNodePayload): Promise<ContentNode> {
    const pageId = requirePageId()
    const updated = await nodeApi.updateNode(pageId, id, payload)
    await reloadNodes()
    canvasNodeId.value = updated.id
    clearHistory()
    return updated
  }

  async function saveNodeText(id: string, changes: Partial<Pick<ContentNode, 'contentVi' | 'contentEn'>>) {
    await saveCanvasNode(id, changes)
  }

  async function saveNodeAttrs(id: string, attrs: NodeAttrs) {
    await saveCanvasNode(id, { attrs })
  }

  async function saveBatchNodeAttrs(updates: Array<{ id: string; attrs: NodeAttrs }>) {
    if (!updates.length) return
    if (updates.length === 1) {
      await saveNodeAttrs(updates[0]!.id, updates[0]!.attrs)
      return
    }
    const pageId = requirePageId()
    const builder = createChangeBuilder()
    for (const { id, attrs } of updates) {
      const node = findNodeById(nodesTree.value, id)
      if (!node) throw new Error('Content block no longer exists')
      builder.putNode(node, { ...builder.current(node), attrs: JSON.parse(JSON.stringify(attrs)) as NodeAttrs })
    }
    const changes = builder.build()
    if (!changes) return
    nodesTree.value = await nodeApi.applyChanges(pageId, changes)
    trackHistory(builder.trackedIds())
  }

  async function saveCanvasNode(id: string, changes: Partial<Pick<ContentNode, 'contentVi' | 'contentEn' | 'attrs'>>) {
    const pageId = requirePageId()
    const node = findNodeById(nodesTree.value, id)
    if (!node) throw new Error('Content block no longer exists')
    const { parentId, tag, sortOrder, attrs, contentVi, contentEn } = node
    const updated = await nodeApi.updateNode(pageId, id, {
      parentId, tag, sortOrder, attrs, contentVi, contentEn, ...changes,
    })
    trackHistory([id])
    node.contentVi = updated.contentVi
    node.contentEn = updated.contentEn
    node.attrs = updated.attrs
  }

  async function insertCanvasNode(payload: SaveNodePayload, editText: boolean) {
    const pageId = requirePageId()
    let created: ContentNode | undefined
    const saved = await runVisualChange(async () => {
      const siblings = findSiblings(nodesTree.value, payload.parentId)
      const before = payload.beforeId ? siblings.findIndex((node) => node.id === payload.beforeId) : siblings.length
      if (before < 0) throw new Error('Insert position is no longer available')
      created = await nodeApi.createNode(pageId, payload)
      siblings.splice(before, 0, created)
      trackHistory(payload.beforeId ? siblings.map((node) => node.id) : [created.id])
      if (payload.beforeId) siblings.forEach((node, index) => { node.sortOrder = index })
    })
    if (!saved || !created) return
    canvasNodeId.value = created.id
    if (editText) autoEditNodeId.value = created.id
  }

  async function deleteNode(id: string): Promise<void> {
    const pageId = requirePageId()
    const node = nodesById.value.get(id)
    if (!node) {
      await nodeApi.deleteNode(pageId, id)
      return
    }

    const oldParent = findNodeById(nodesTree.value, node.parentId)
    const oldRemaining = findSiblings(nodesTree.value, node.parentId).filter((item) => item.id !== id)
    const unwrapOldGrid = !!oldParent && isPlainRowGrid(oldParent) && oldRemaining.length <= 1
    const oldCols = oldParent ? Math.max(1, Number(oldParent.attrs.cols) || 2) : 1
    const shrinkOldGrid = !!oldParent &&
      !unwrapOldGrid &&
      isSingleRowGrid(oldParent) &&
      oldRemaining.length >= 2 &&
      oldCols === oldParent.children.length &&
      oldCols <= MAX_AUTO_ROW_COLS &&
      oldRemaining.every((ch) => (Number(ch.attrs.colSpan) || 1) === 1)

    if (unwrapOldGrid || shrinkOldGrid) {
      const builder = createChangeBuilder()
      for (const item of flattenTree([node])) builder.removeExisting(item)

      if (unwrapOldGrid && oldParent) {
        const outerParentId = oldParent.parentId
        const outerParent = findNodeById(nodesTree.value, outerParentId)
        const outerSiblings = [...findSiblings(nodesTree.value, outerParentId)]
        const gridIdx = outerSiblings.findIndex((item) => item.id === oldParent.id)
        const survivor = oldRemaining[0]
        if (gridIdx >= 0) {
          if (survivor) outerSiblings.splice(gridIdx, 1, survivor)
          else outerSiblings.splice(gridIdx, 1)
        }
        builder.removeExisting(oldParent)
        outerSiblings.forEach((item, idx) => {
          if (survivor && item.id === survivor.id) {
            const attrs = outerParent?.tag === 'grid'
              ? cleanIntoRowAttrs(survivor.attrs)
              : cleanGridItemAttrs(survivor.attrs, true)
            builder.putNode(survivor, { ...builder.current(survivor), parentId: outerParentId, sortOrder: idx, attrs })
          } else {
            builder.putNode(item, { ...builder.current(item), parentId: outerParentId, sortOrder: idx })
          }
        })
      } else if (shrinkOldGrid && oldParent) {
        oldRemaining.forEach((item, idx) => {
          builder.putNode(item, { ...builder.current(item), parentId: oldParent.id, sortOrder: idx })
        })
        const draftParent = builder.current(oldParent)
        builder.putNode(oldParent, { ...draftParent, attrs: withUpdatedGridCols(draftParent.attrs, oldRemaining.length) })
      }

      const changes = builder.build()
      if (changes) {
        nodesTree.value = await nodeApi.applyChanges(pageId, changes)
        trackHistory(builder.trackedIds())
      }
      const nextSelection = oldRemaining[0]?.id ?? oldParent?.parentId ?? null
      if (canvasNodeId.value === id || findNodeById(node.children, canvasNodeId.value)) {
        canvasNodeId.value = nextSelection
      }
      if (!visualSaving.value) clearHistory()
      return
    }

    await nodeApi.deleteNode(pageId, id)
    trackHistory(flattenTree([node]).map((item) => item.id))

    const siblings = findSiblings(nodesTree.value, node.parentId)
    const index = siblings.findIndex((item) => item.id === id)
    if (index >= 0) siblings.splice(index, 1)
    const nextSelection = siblings[index]?.id ?? siblings[index - 1]?.id ?? node.parentId
    if (canvasNodeId.value === id || findNodeById(node.children, canvasNodeId.value)) {
      canvasNodeId.value = nextSelection
    }
    if (!visualSaving.value) clearHistory()
  }

  async function moveNodeOrder(node: ContentNode, direction: -1 | 1): Promise<void> {
    const siblings = findSiblings(nodesTree.value, node.parentId)
    const idx = siblings.findIndex((s) => s.id === node.id)
    const target = siblings[idx + direction]
    if (idx < 0 || !target) return
    await moveNode(node.id, target.id, direction === -1 ? 'before' : 'after')
  }

  function canJoinRow(sourceId: string, targetId: string): boolean {
    const source = nodesById.value.get(sourceId)
    const target = nodesById.value.get(targetId)
    if (!source || !target || sourceId === targetId) return false
    if (source.tag === 'section' || target.tag === 'section') return false
    if (findNodeById(source.children, targetId) || findNodeById(target.children, sourceId)) return false

    if (target.tag === 'grid') {
      if (source.parentId === target.id || !isSingleRowGrid(target)) return false
      const totalSpan = target.children.reduce((sum, ch) => sum + Math.max(1, Number(ch.attrs.colSpan) || 1), 0)
      return target.children.length < MAX_AUTO_ROW_COLS && totalSpan < MAX_AUTO_ROW_COLS
    }

    const targetParent = findNodeById(nodesTree.value, target.parentId)
    if (targetParent?.tag === 'grid') {
      if (source.parentId === targetParent.id || !isSingleRowGrid(targetParent)) return false
      const totalSpan = targetParent.children.reduce((sum, ch) => sum + Math.max(1, Number(ch.attrs.colSpan) || 1), 0)
      return targetParent.children.length < MAX_AUTO_ROW_COLS && totalSpan < MAX_AUTO_ROW_COLS
    }

    if (!targetParent) return true
    if (['section', 'card'].includes(targetParent.tag)) {
      return targetParent.attrs.stackDirection !== 'row'
    }
    return false
  }

  function canMoveNode(sourceId: string, targetId: string, placement: NodePlacement, fromOutline = false) {
    if (placement === 'row-before' || placement === 'row-after') {
      return canJoinRow(sourceId, targetId)
    }
    const source = nodesById.value.get(sourceId)
    const target = nodesById.value.get(targetId)
    if (!source || !target || sourceId === targetId || findNodeById(source.children, targetId)) return false
    const parentId = placement === 'inside' ? target.id : target.parentId
    if (source.parentId === parentId) return placement !== 'inside'
    const currentParent = findNodeById(nodesTree.value, source.parentId)
    const newParent = findNodeById(nodesTree.value, parentId)
    if (!newParent) return (fromOutline || currentParent?.tag === 'grid') && parentId === null && (source.tag === 'section' || fromOutline || currentParent?.tag === 'grid')
    if (!['section', 'grid', 'card', 'badge-group'].includes(newParent.tag)) return false
    if (!fromOutline && placement !== 'inside' && currentParent?.tag !== newParent.tag) {
      if (newParent.tag === 'badge-group' && source.tag === 'badge') return true
      const containerTags = ['section', 'card', 'grid']
      if (!containerTags.includes(currentParent?.tag ?? '') || !containerTags.includes(newParent.tag)) return false
    }
    if (newParent.tag === 'badge-group') return source.tag === 'badge'
    if (['card', 'grid', 'section'].includes(newParent.tag)) return source.tag !== 'section'
    return currentParent?.tag === newParent.tag
  }

  async function moveNode(sourceId: string, targetId: string, placement: NodePlacement, fromOutline = false) {
    if (placement === 'row-before' || placement === 'row-after') {
      await performMoveIntoRow(sourceId, targetId, placement === 'row-before' ? 'before' : 'after')
      return
    }
    if (!canMoveNode(sourceId, targetId, placement, fromOutline)) return
    const source = nodesById.value.get(sourceId)!
    const target = nodesById.value.get(targetId)!
    const oldParentId = source.parentId
    const newParentId = placement === 'inside' ? target.id : target.parentId

    if (oldParentId === newParentId) {
      const destination = findSiblings(nodesTree.value, newParentId)
      const reordered = destination.filter((node) => node.id !== sourceId)
      const targetIndex = reordered.findIndex((node) => node.id === targetId)
      const index = placement === 'inside' ? reordered.length : targetIndex + Number(placement === 'after')
      reordered.splice(index, 0, source)

      const sameGrid = findNodeById(nodesTree.value, newParentId)
      if (sameGrid?.tag === 'grid' && !fromOutline) {
        const curCols = Math.max(1, Number(sameGrid.attrs.cols) || 2)
        const srcOldIdx = destination.findIndex((node) => node.id === sourceId)
        const tgtOldIdx = destination.findIndex((node) => node.id === targetId)
        const allUnit = destination.every((ch) => (Number(ch.attrs.colSpan) || 1) === 1 && !ch.attrs.colStart)
        // Promote lone overflow item from row 2 onto row 1 when dragged onto row 1
        if (
          allUnit &&
          curCols < MAX_AUTO_ROW_COLS &&
          destination.length === curCols + 1 &&
          srcOldIdx >= curCols &&
          tgtOldIdx >= 0 &&
          tgtOldIdx < curCols
        ) {
          const builder = createChangeBuilder()
          reordered.forEach((node, sortOrder) => {
            builder.putNode(node, { ...builder.current(node), parentId: newParentId, sortOrder })
          })
          builder.putNode(sameGrid, { ...builder.current(sameGrid), attrs: withUpdatedGridCols(sameGrid.attrs, destination.length) })
          const changes = builder.build()
          if (changes) {
            nodesTree.value = await nodeApi.applyChanges(requirePageId(), changes)
            trackHistory(builder.trackedIds())
            if (!visualSaving.value) clearHistory()
          }
          return
        }
        // Keep custom column widths paired with their blocks when reordering within a single-row grid
        if (
          Array.isArray(sameGrid.attrs.colWidths) &&
          sameGrid.attrs.colWidths.length === destination.length &&
          destination.length === curCols &&
          !reordered.every((node, i) => node.id === destination[i]?.id)
        ) {
          const builder = createChangeBuilder()
          const nextWidths = reordered.map((node) => {
            const oldIdx = destination.findIndex((d) => d.id === node.id)
            return sameGrid.attrs.colWidths![oldIdx] ?? Math.round((1000 / curCols)) / 10
          })
          reordered.forEach((node, sortOrder) => {
            builder.putNode(node, {
              ...builder.current(node),
              parentId: newParentId,
              sortOrder,
              attrs: node.id === sourceId ? cleanGridItemAttrs(node.attrs) : node.attrs,
            })
          })
          builder.putNode(sameGrid, {
            ...builder.current(sameGrid),
            attrs: { ...sameGrid.attrs, colWidths: nextWidths },
          })
          const changes = builder.build()
          if (changes) {
            nodesTree.value = await nodeApi.applyChanges(requirePageId(), changes)
            trackHistory(builder.trackedIds())
            if (!visualSaving.value) clearHistory()
          }
          return
        }
      }

      const gridPosition = !!source.attrs.colStart || Object.values(source.attrs.responsive ?? {}).some((attrs) => !!attrs?.colStart)
      if (!gridPosition && reordered.every((node, i) => node.id === destination[i]?.id)) return
      const items: NodeReorderItem[] = reordered.map((node, sortOrder) => ({
        id: node.id, parentId: newParentId, sortOrder,
        clearGridPosition: node.id === sourceId && gridPosition,
      }))
      nodesTree.value = await nodeApi.reorderNodes(requirePageId(), items)
      trackHistory(items.map((item) => item.id))
      if (!visualSaving.value) clearHistory()
      return
    }

    const builder = createChangeBuilder()
    const oldParent = findNodeById(nodesTree.value, oldParentId)
    const newParent = findNodeById(nodesTree.value, newParentId)
    const oldRemaining = findSiblings(nodesTree.value, oldParentId).filter((node) => node.id !== sourceId)
    const unwrapOldGrid = !!oldParent && isPlainRowGrid(oldParent) && oldRemaining.length <= 1

    const destSiblings = findSiblings(nodesTree.value, newParentId).filter((node) => node.id !== sourceId)
    const targetIndex = destSiblings.findIndex((node) => node.id === targetId)
    const insertIndex = placement === 'inside' ? destSiblings.length : targetIndex + Number(placement === 'after')
    destSiblings.splice(insertIndex, 0, source)

    if (unwrapOldGrid && oldParent) {
      const survivor = oldRemaining[0]
      builder.removeExisting(oldParent)

      if (oldParent.parentId === newParentId) {
        const gridIdx = destSiblings.findIndex((node) => node.id === oldParent.id)
        if (gridIdx >= 0) {
          if (survivor) destSiblings.splice(gridIdx, 1, survivor)
          else destSiblings.splice(gridIdx, 1)
        }
      } else {
        const outerParentId = oldParent.parentId
        const outerParent = findNodeById(nodesTree.value, outerParentId)
        const outerSiblings = [...findSiblings(nodesTree.value, outerParentId)]
        const gridIdx = outerSiblings.findIndex((node) => node.id === oldParent.id)
        if (gridIdx >= 0) {
          if (survivor) outerSiblings.splice(gridIdx, 1, survivor)
          else outerSiblings.splice(gridIdx, 1)
        }
        outerSiblings.forEach((node, idx) => {
          if (survivor && node.id === survivor.id) {
            const attrs = outerParent?.tag === 'grid'
              ? cleanIntoRowAttrs(survivor.attrs)
              : cleanGridItemAttrs(survivor.attrs, true)
            builder.putNode(survivor, { ...builder.current(survivor), parentId: outerParentId, sortOrder: idx, attrs })
          } else {
            builder.putNode(node, { ...builder.current(node), parentId: outerParentId, sortOrder: idx })
          }
        })
      }
    } else {
      oldRemaining.forEach((node, idx) => {
        builder.putNode(node, { ...builder.current(node), parentId: oldParentId, sortOrder: idx })
      })
      if (oldParent && isSingleRowGrid(oldParent) && oldRemaining.length >= 2) {
        const oldCols = Math.max(1, Number(oldParent.attrs.cols) || 2)
        const allUnitSpan = oldRemaining.every((ch) => (Number(ch.attrs.colSpan) || 1) === 1)
        if (allUnitSpan && oldCols === oldParent.children.length && oldCols <= MAX_AUTO_ROW_COLS) {
          const draftParent = builder.current(oldParent)
          builder.putNode(oldParent, { ...draftParent, attrs: withUpdatedGridCols(draftParent.attrs, oldRemaining.length) })
        }
      }
    }

    const unwrappedSurvivor = unwrapOldGrid ? oldRemaining[0] : undefined
    destSiblings.forEach((node, idx) => {
      if (node.id === source.id) {
        const attrs = newParent?.tag === 'grid'
          ? cleanIntoRowAttrs(source.attrs)
          : cleanGridItemAttrs(source.attrs, oldParent?.tag === 'grid')
        builder.putNode(source, { ...builder.current(source), parentId: newParentId, sortOrder: idx, attrs })
      } else if (unwrappedSurvivor && node.id === unwrappedSurvivor.id) {
        const attrs = newParent?.tag === 'grid'
          ? cleanIntoRowAttrs(unwrappedSurvivor.attrs)
          : cleanGridItemAttrs(unwrappedSurvivor.attrs, true)
        builder.putNode(unwrappedSurvivor, { ...builder.current(unwrappedSurvivor), parentId: newParentId, sortOrder: idx, attrs })
      } else {
        builder.putNode(node, { ...builder.current(node), parentId: newParentId, sortOrder: idx })
      }
    })

    if (newParent && isSingleRowGrid(newParent) && !fromOutline) {
      const currentCols = Math.max(1, Number(newParent.attrs.cols) || 2)
      const existingSpan = newParent.children.reduce((sum, ch) => sum + Math.max(1, Number(ch.attrs.colSpan) || 1), 0)
      const nextSpan = existingSpan + 1
      if (nextSpan > currentCols && nextSpan <= MAX_AUTO_ROW_COLS) {
        const draftParent = builder.current(newParent)
        builder.putNode(newParent, { ...draftParent, attrs: withUpdatedGridCols(draftParent.attrs, nextSpan) })
      }
    }

    const changes = builder.build()
    if (!changes) return
    nodesTree.value = await nodeApi.applyChanges(requirePageId(), changes)
    trackHistory(builder.trackedIds())
    if (!visualSaving.value) clearHistory()
  }

  async function performMoveIntoRow(sourceId: string, targetId: string, side: 'before' | 'after') {
    if (!canJoinRow(sourceId, targetId)) return
    const source = nodesById.value.get(sourceId)!
    const target = nodesById.value.get(targetId)!

    if (target.tag === 'grid') {
      if (!target.children.length) {
        await moveNode(sourceId, target.id, 'inside')
      } else {
        const anchor = side === 'before' ? target.children[0]! : target.children[target.children.length - 1]!
        await moveNode(sourceId, anchor.id, side)
      }
      return
    }

    const targetParent = findNodeById(nodesTree.value, target.parentId)
    if (targetParent?.tag === 'grid') {
      await moveNode(sourceId, target.id, side)
      return
    }

    const targetParentId = target.parentId
    const oldParentId = source.parentId
    const oldParent = findNodeById(nodesTree.value, oldParentId)
    const oldRemaining = findSiblings(nodesTree.value, oldParentId).filter((n) => n.id !== sourceId)
    const unwrapOldGrid = oldParentId !== targetParentId && !!oldParent && isPlainRowGrid(oldParent) && oldRemaining.length <= 1

    const parentList = [...findSiblings(nodesTree.value, targetParentId)].filter((n) => n.id !== sourceId)
    const builder = createChangeBuilder()

    if (unwrapOldGrid && oldParent) {
      const survivor = oldRemaining[0]
      builder.removeExisting(oldParent)
      if (oldParent.parentId === targetParentId) {
        const oldGridIdx = parentList.findIndex((n) => n.id === oldParent.id)
        if (oldGridIdx >= 0) {
          if (survivor) parentList.splice(oldGridIdx, 1, survivor)
          else parentList.splice(oldGridIdx, 1)
        }
      } else {
        const outerParentId = oldParent.parentId
        const outerParent = findNodeById(nodesTree.value, outerParentId)
        const outerSiblings = [...findSiblings(nodesTree.value, outerParentId)]
        const oldGridIdx = outerSiblings.findIndex((n) => n.id === oldParent.id)
        if (oldGridIdx >= 0) {
          if (survivor) outerSiblings.splice(oldGridIdx, 1, survivor)
          else outerSiblings.splice(oldGridIdx, 1)
        }
        outerSiblings.forEach((node, idx) => {
          if (survivor && node.id === survivor.id) {
            const attrs = outerParent?.tag === 'grid'
              ? cleanIntoRowAttrs(survivor.attrs)
              : cleanGridItemAttrs(survivor.attrs, true)
            builder.putNode(survivor, { ...builder.current(survivor), parentId: outerParentId, sortOrder: idx, attrs })
          } else {
            builder.putNode(node, { ...builder.current(node), parentId: outerParentId, sortOrder: idx })
          }
        })
      }
    } else if (oldParentId !== targetParentId) {
      oldRemaining.forEach((node, idx) => {
        builder.putNode(node, { ...builder.current(node), parentId: oldParentId, sortOrder: idx })
      })
      if (oldParent && isSingleRowGrid(oldParent) && oldRemaining.length >= 2) {
        const oldCols = Math.max(1, Number(oldParent.attrs.cols) || 2)
        const allUnitSpan = oldRemaining.every((ch) => (Number(ch.attrs.colSpan) || 1) === 1)
        if (allUnitSpan && oldCols === oldParent.children.length && oldCols <= MAX_AUTO_ROW_COLS) {
          const draftParent = builder.current(oldParent)
          builder.putNode(oldParent, { ...draftParent, attrs: withUpdatedGridCols(draftParent.attrs, oldRemaining.length) })
        }
      }
    }

    const targetIndex = parentList.findIndex((n) => n.id === targetId)
    if (targetIndex < 0) return

    const random = crypto.getRandomValues(new Uint32Array(3))
    const gridId = `node-${Array.from(random, (v) => v.toString(36)).join('-')}`
    const gridNode: BlockState = {
      id: gridId,
      parentId: targetParentId,
      tag: 'grid',
      sortOrder: targetIndex,
      attrs: { cols: 2, gap: 4 },
      contentVi: '',
      contentEn: '',
    }
    builder.createNew(gridNode)

    const unwrappedSurvivor = unwrapOldGrid ? oldRemaining[0] : undefined
    parentList.forEach((node, idx) => {
      if (node.id === targetId) {
        gridNode.sortOrder = idx
        return
      }
      if (unwrappedSurvivor && node.id === unwrappedSurvivor.id) {
        const attrs = targetParent?.tag === 'grid'
          ? cleanIntoRowAttrs(unwrappedSurvivor.attrs)
          : cleanGridItemAttrs(unwrappedSurvivor.attrs, true)
        builder.putNode(unwrappedSurvivor, { ...builder.current(unwrappedSurvivor), parentId: targetParentId, sortOrder: idx, attrs })
      } else {
        builder.putNode(node, { ...builder.current(node), parentId: targetParentId, sortOrder: idx })
      }
    })

    builder.putNode(source, {
      ...builder.current(source),
      parentId: gridId,
      sortOrder: side === 'before' ? 0 : 1,
      attrs: cleanIntoRowAttrs(source.attrs),
    })
    builder.putNode(target, {
      ...builder.current(target),
      parentId: gridId,
      sortOrder: side === 'before' ? 1 : 0,
      attrs: cleanIntoRowAttrs(target.attrs),
    })

    const changes = builder.build()
    if (!changes) return
    nodesTree.value = await nodeApi.applyChanges(requirePageId(), changes)
    trackHistory(builder.trackedIds())
    if (!visualSaving.value) clearHistory()
  }

  async function moveIntoRow(sourceId: string, targetId: string, side: 'before' | 'after') {
    if (!canJoinRow(sourceId, targetId)) return
    if (visualSaving.value) {
      await performMoveIntoRow(sourceId, targetId, side)
      canvasNodeId.value = sourceId
      return
    }
    if (await runVisualChange(() => performMoveIntoRow(sourceId, targetId, side))) {
      canvasNodeId.value = sourceId
    }
  }

  async function pairWithNextInRow(id: string) {
    const source = nodesById.value.get(id)
    if (!source || source.tag === 'section') return
    const siblings = findSiblings(nodesTree.value, source.parentId)
    const index = siblings.findIndex((node) => node.id === id)
    if (index < 0) return
    const next = siblings[index + 1]
    if (next && canJoinRow(id, next.id)) {
      await moveIntoRow(id, next.id, 'before')
      return
    }
    const prev = siblings[index - 1]
    if (prev && canJoinRow(id, prev.id)) {
      await moveIntoRow(id, prev.id, 'after')
    }
  }

  async function extractFromRow(id: string) {
    const node = nodesById.value.get(id)
    const parent = node?.parentId ? nodesById.value.get(node.parentId) : undefined
    if (!node || parent?.tag !== 'grid') return
    if (parent.children.length <= 1 && isPlainRowGrid(parent)) {
      const builder = createChangeBuilder()
      const outerParentId = parent.parentId
      const outerParent = findNodeById(nodesTree.value, outerParentId)
      const outerSiblings = [...findSiblings(nodesTree.value, outerParentId)]
      const gridIdx = outerSiblings.findIndex((item) => item.id === parent.id)
      if (gridIdx < 0) return
      outerSiblings.splice(gridIdx, 1, node)
      builder.removeExisting(parent)
      outerSiblings.forEach((item, idx) => {
        if (item.id === node.id) {
          const attrs = outerParent?.tag === 'grid'
            ? cleanIntoRowAttrs(node.attrs)
            : cleanGridItemAttrs(node.attrs, true)
          builder.putNode(node, { ...builder.current(node), parentId: outerParentId, sortOrder: idx, attrs })
        } else {
          builder.putNode(item, { ...builder.current(item), parentId: outerParentId, sortOrder: idx })
        }
      })
      const changes = builder.build()
      if (!changes) return
      if (await runVisualChange(async () => {
        nodesTree.value = await nodeApi.applyChanges(requirePageId(), changes)
        trackHistory(builder.trackedIds())
      })) {
        canvasNodeId.value = id
      }
      return
    }
    if (await runVisualChange(() => moveNode(id, parent.id, 'after'))) {
      canvasNodeId.value = id
    }
  }

  async function duplicateCanvasNode(id: string) {
    const source = nodesById.value.get(id)
    if (!source) return
    const siblings = findSiblings(nodesTree.value, source.parentId)
    const index = siblings.findIndex((node) => node.id === id) + 1
    const expected: BlockState[] = []
    const replacement: BlockState[] = []
    const copies = new Map<string, string>()
    const descendants = flattenTree([source])
    for (const node of descendants) {
      const random = crypto.getRandomValues(new Uint32Array(3))
      copies.set(node.id, `node-${Array.from(random, (value) => value.toString(36)).join('-')}`)
    }
    const rootId = copies.get(id)!
    for (const node of descendants) {
      const copy = blockState(node)
      copy.id = copies.get(node.id)!
      if (node.id === id) {
        copy.sortOrder = index
        delete copy.attrs.colStart
        for (const variant of Object.values(copy.attrs.responsive ?? {})) {
          if (variant) delete variant.colStart
        }
      } else {
        copy.parentId = copies.get(node.parentId!)!
      }
      replacement.push(copy)
    }
    siblings.forEach((node, position) => {
      const order = position < index ? position : position + 1
      if (order === node.sortOrder) return
      const state = blockState(node)
      expected.push(state)
      replacement.push({ ...state, sortOrder: order })
    })
    if (await runVisualChange(async () => {
      nodesTree.value = await nodeApi.applyChanges(requirePageId(), { expected, replacement })
      trackHistory(replacement.map((node) => node.id))
    })) canvasNodeId.value = rootId
  }

  async function runVisualChange(change: () => Promise<void>, remember = true) {
    if (visualSaving.value) return false
    const before = remember ? new Map(flatNodes.value.map((node) => [node.id, blockState(node)])) : null
    historyIds = remember ? new Set() : null
    visualSaving.value = true
    visualError.value = ''
    try {
      await change()
      if (before && historyIds?.size) {
        const expected: BlockState[] = []
        const replacement: BlockState[] = []
        for (const id of historyIds) {
          const old = before.get(id)
          const current = nodesById.value.get(id)
          const next = current ? blockState(current) : undefined
          if (JSON.stringify(old) === JSON.stringify(next)) continue
          if (old) expected.push(old)
          if (next) replacement.push(next)
        }
        if (expected.length || replacement.length) {
          undoStack.value = [...undoStack.value.slice(-29), { expected, replacement }]
          redoStack.value = []
          visualSaved.value = true
        }
      }
      return true
    } catch (err) {
      visualError.value = err instanceof Error ? err.message : String(err)
      return false
    } finally {
      visualSaving.value = false
      historyIds = null
    }
  }

  async function performInspectorFlush(): Promise<boolean> {
    const session = inspectorSession
    if (!session) return true
    inspectorSession = null

    const currentNode = findNodeById(nodesTree.value, session.nodeId)
    if (!currentNode) {
      if (inspectorDraft.value?.id === session.nodeId) inspectorDraft.value = null
      return true
    }

    const fullAttrs = JSON.parse(JSON.stringify(
      saveDeviceAttrs(currentNode.attrs, session.draft, session.isGrid, session.device),
    )) as NodeAttrs

    if (JSON.stringify(fullAttrs) === JSON.stringify(session.before.attrs)) {
      if (!inspectorSession && inspectorDraft.value?.id === session.nodeId) {
        inspectorDraft.value = null
      }
      visualError.value = ''
      return true
    }

    visualSaving.value = true
    visualError.value = ''
    try {
      const updated = await nodeApi.updateNode(requirePageId(), session.nodeId, {
        parentId: currentNode.parentId,
        tag: currentNode.tag,
        sortOrder: currentNode.sortOrder,
        attrs: fullAttrs,
        contentVi: currentNode.contentVi,
        contentEn: currentNode.contentEn,
      })
      currentNode.contentVi = updated.contentVi
      currentNode.contentEn = updated.contentEn
      currentNode.attrs = updated.attrs
      const after = blockState(currentNode)

      if (JSON.stringify(session.before) !== JSON.stringify(after)) {
        undoStack.value = [...undoStack.value.slice(-29), { expected: [session.before], replacement: [after] }]
        redoStack.value = []
        visualSaved.value = true
      }

      const nextSession = inspectorSession as InspectorSession | null
      if (nextSession?.nodeId === session.nodeId) {
        nextSession.before = after
      } else if (!nextSession && inspectorDraft.value?.id === session.nodeId) {
        inspectorDraft.value = null
      }
      return true
    } catch (err) {
      visualError.value = err instanceof Error ? err.message : String(err)
      if (!inspectorSession) {
        inspectorSession = session
        inspectorDraft.value = { id: session.nodeId, attrs: { ...session.draft } }
      }
      return false
    } finally {
      visualSaving.value = false
    }
  }

  async function flushInspectorSave(): Promise<boolean> {
    if (inspectorTimer) {
      clearTimeout(inspectorTimer)
      inspectorTimer = null
    }
    if (inspectorFlushPromise) {
      const ok = await inspectorFlushPromise
      if (!ok) return false
    }
    if (!inspectorSession) return true
    const run = performInspectorFlush()
    inspectorFlushPromise = run
    try {
      return await run
    } finally {
      if (inspectorFlushPromise === run) inspectorFlushPromise = null
    }
  }

  function queueInspectorDraft(node: ContentNode, nextAttrs: NodeAttrs, device: CanvasDevice) {
    if (inspectorSession && (inspectorSession.nodeId !== node.id || inspectorSession.device !== device)) {
      void flushInspectorSave()
    }
    const copy = JSON.parse(JSON.stringify(nextAttrs)) as NodeAttrs
    const before = inspectorSession?.nodeId === node.id && inspectorSession.device === device
      ? inspectorSession.before
      : blockState(node)
    inspectorSession = {
      nodeId: node.id,
      device,
      before,
      draft: copy,
      isGrid: node.tag === 'grid',
      revision: ++inspectorRevision,
    }
    inspectorDraft.value = { id: node.id, attrs: { ...copy } }
    visualError.value = ''
    if (inspectorTimer) clearTimeout(inspectorTimer)
    inspectorTimer = setTimeout(() => {
      inspectorTimer = null
      void flushInspectorSave()
    }, 450)
  }

  function discardInspectorDraft() {
    if (inspectorTimer) {
      clearTimeout(inspectorTimer)
      inspectorTimer = null
    }
    inspectorSession = null
    inspectorDraft.value = null
    visualError.value = ''
  }

  async function stepHistory(direction: 'undo' | 'redo') {
    if (resizingNodeId.value || draggedNodeId.value) return
    if (!(await flushActiveTextSave())) return
    if (!(await flushInspectorSave())) return
    const from = direction === 'undo' ? undoStack : redoStack
    const to = direction === 'undo' ? redoStack : undoStack
    const entry = from.value.at(-1)
    if (!entry) return
    const request = direction === 'undo'
      ? { expected: entry.replacement, replacement: entry.expected }
      : entry
    if (await runVisualChange(async () => {
      nodesTree.value = await nodeApi.applyChanges(requirePageId(), request)
      if (canvasNodeId.value && !nodesById.value.has(canvasNodeId.value)) canvasNodeId.value = null
    }, false)) {
      from.value.pop()
      to.value.push(entry)
      visualSaved.value = true
    }
  }

  function presetToStates(preset: PresetNode, parentId: string | null, sortOrder: number, out: BlockState[], usedAnchors: Set<string>): string {
    const id = newNodeId()
    const attrs = JSON.parse(JSON.stringify(preset.attrs)) as NodeAttrs
    if (preset.tag === 'section' && attrs.anchor) {
      let anchor = attrs.anchor
      for (let i = 2; usedAnchors.has(anchor) && i < 100; i++) anchor = `${attrs.anchor}-${i}`
      usedAnchors.add(anchor)
      attrs.anchor = anchor
    }
    out.push({ id, parentId, tag: preset.tag, sortOrder, attrs, contentVi: preset.contentVi, contentEn: preset.contentEn })
    preset.children.forEach((child, index) => presetToStates(child, id, index, out, usedAnchors))
    return id
  }

  /** Inserts a ready-made section (with fresh ids) as ONE undoable batch. */
  async function insertSectionPreset(presetId: string, beforeId?: string): Promise<boolean> {
    const preset = getSectionPreset(presetId)
    if (!preset) return false
    if (!(await flushActiveTextSave()) || !(await flushInspectorSave())) return false
    const pageId = requirePageId()
    const roots = findSiblings(nodesTree.value, null)
    const found = beforeId ? roots.findIndex((node) => node.id === beforeId) : -1
    const index = found >= 0 ? found : roots.length
    const usedAnchors = new Set(flatNodes.value.map((node) => node.attrs.anchor).filter((a): a is string => !!a))
    const created: BlockState[] = []
    const rootId = presetToStates(preset.build(), null, index, created, usedAnchors)
    const expected: BlockState[] = []
    const replacement: BlockState[] = [...created]
    roots.forEach((node, position) => {
      const order = position < index ? position : position + 1
      if (order === node.sortOrder) return
      const state = blockState(node)
      expected.push(state)
      replacement.push({ ...state, sortOrder: order })
    })
    const saved = await runVisualChange(async () => {
      nodesTree.value = await nodeApi.applyChanges(pageId, { expected, replacement })
      trackHistory(replacement.map((node) => node.id))
    })
    if (!saved) return false
    canvasNodeId.value = rootId
    await nextTick()
    document.querySelector(`[data-node-id="${rootId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return true
  }

  /** Copies all text of one language over the other (non-empty source text only), as ONE undoable batch. */
  async function copyLanguageContent(from: 'vi' | 'en', to: 'vi' | 'en'): Promise<boolean> {
    if (from === to) return false
    if (!(await flushActiveTextSave()) || !(await flushInspectorSave())) return false
    const pageId = requirePageId()
    const source = from === 'vi' ? 'contentVi' : 'contentEn'
    const target = to === 'vi' ? 'contentVi' : 'contentEn'
    const expected: BlockState[] = []
    const replacement: BlockState[] = []
    for (const node of flatNodes.value) {
      const text = node[source]
      if (!text.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() || node[target] === text) continue
      const state = blockState(node)
      expected.push(state)
      replacement.push({ ...state, [target]: text } as BlockState)
    }
    if (!replacement.length) return true
    return runVisualChange(async () => {
      nodesTree.value = await nodeApi.applyChanges(pageId, { expected, replacement })
      trackHistory(replacement.map((node) => node.id))
    })
  }

  /** Replaces the page with a clean, neutral starter (hero + projects + contact) as ONE undoable batch. */
  async function resetDefaultTree(): Promise<void> {
    activeTextId.value = null
    activeTextSaver = null
    if (!(await flushInspectorSave())) discardInspectorDraft()
    const pageId = requirePageId()
    const usedAnchors = new Set<string>()
    const replacement: BlockState[] = []
    const starter = ['hero-intro', 'projects', 'contact']
    for (const [index, presetId] of starter.entries()) {
      const preset = getSectionPreset(presetId)
      if (preset) presetToStates(preset.build(), null, index, replacement, usedAnchors)
    }
    const expected = flatNodes.value.map(blockState)
    const saved = await runVisualChange(async () => {
      nodesTree.value = await nodeApi.applyChanges(pageId, { expected, replacement })
      trackHistory([...expected, ...replacement].map((node) => node.id))
    })
    if (!saved) throw new Error(visualError.value || 'Reset failed')
    canvasNodeId.value = null
  }

  async function importPageNodes(blocks: BlockState[]): Promise<void> {
    discardInspectorDraft()
    nodesTree.value = await nodeApi.importNodes(requirePageId(), blocks)
    canvasNodeId.value = null
    clearHistory()
  }

  async function toggleNodeHidden(id: string): Promise<boolean> {
    if (!(await flushActiveTextSave()) || !(await flushInspectorSave())) return false
    const node = nodesById.value.get(id)
    if (!node) return false
    const nextAttrs = JSON.parse(JSON.stringify(node.attrs ?? {})) as NodeAttrs
    if (nextAttrs.hidden) delete nextAttrs.hidden
    else nextAttrs.hidden = true
    return runVisualChange(() => saveNodeAttrs(id, nextAttrs))
  }

  async function recolorAccentNodes(oldPrimary: string | undefined, newPrimary: string): Promise<boolean> {
    if (!(await flushActiveTextSave()) || !(await flushInspectorSave())) return false
    const updates = computeAccentRecolorUpdates(flatNodes.value, oldPrimary, newPrimary)
    if (!updates.length) return true
    return runVisualChange(() => saveBatchNodeAttrs(updates))
  }

  async function replaceWithImportedBlocks(replacement: BlockState[]): Promise<void> {
    if (replacement.length > 300) {
      throw new Error('Imported CV exceeds maximum 300 blocks per page')
    }
    if (!(await flushActiveTextSave()) || !(await flushInspectorSave())) {
      discardInspectorDraft()
    }
    const pageId = requirePageId()
    const expected = flatNodes.value.map(blockState)
    const saved = await runVisualChange(async () => {
      nodesTree.value = await nodeApi.applyChanges(pageId, { expected, replacement })
      trackHistory([...expected, ...replacement].map((node) => node.id))
    })
    if (!saved) {
      await importPageNodes(replacement)
    }
    canvasNodeId.value = null
  }

  async function appendImportedBlocks(incoming: BlockState[]): Promise<void> {
    if (!incoming.length) return
    if (flatNodes.value.length + incoming.length > 300) {
      throw new Error('Combined blocks would exceed the 300-block limit per page')
    }
    if (!(await flushActiveTextSave()) || !(await flushInspectorSave())) {
      throw new Error(visualError.value || 'Failed to save pending changes before import')
    }
    const pageId = requirePageId()
    let nextRootOrder = nodesTree.value.length
    const replacement = incoming.map((block) => {
      if (block.parentId === null) {
        return { ...block, sortOrder: nextRootOrder++ }
      }
      return block
    })
    const saved = await runVisualChange(async () => {
      nodesTree.value = await nodeApi.applyChanges(pageId, { expected: [], replacement })
      trackHistory(replacement.map((node) => node.id))
    })
    if (!saved) {
      throw new Error(visualError.value || 'Failed to append imported blocks')
    }
    const firstRoot = replacement.find((b) => b.parentId === null)
    if (firstRoot) canvasNodeId.value = firstRoot.id
  }

  return {
    nodesTree,
    flatNodes,
    nodesById,
    currentPageId,
    editMode,
    nodesLoading,
    nodesError,
    setPublicNodes,
    loadPageNodes,
    reloadNodes,
    createNode,
    updateNode,
    deleteNode,
    moveNodeOrder,
    moveNode,
    canMoveNode,
    canJoinRow,
    saveNodeText,
    saveNodeAttrs,
    saveBatchNodeAttrs,
    insertCanvasNode,
    moveIntoRow,
    pairWithNextInRow,
    extractFromRow,
    duplicateCanvasNode,
    undoStack,
    redoStack,
    stepHistory,
    clearHistory,
    visualSaved,
    workspacePanel,
    inspectorDraft,
    queueInspectorDraft,
    flushInspectorSave,
    discardInspectorDraft,
    canvasNodeId,
    draggedNodeId,
    dragPointer,
    dropTarget,
    autoEditNodeId,
    resizingNodeId,
    gridResizePreview,
    activeTextId,
    visualSaving,
    visualError,
    runVisualChange,
    registerActiveTextSaver,
    flushActiveTextSave,
    insertSectionPreset,
    copyLanguageContent,
    resetDefaultTree,
    importPageNodes,
    toggleNodeHidden,
    recolorAccentNodes,
    replaceWithImportedBlocks,
    appendImportedBlocks,
  }
}
