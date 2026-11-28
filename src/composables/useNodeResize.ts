import { onBeforeUnmount, ref, type ShallowRef } from 'vue'
import { useCanvasLayout } from '@/composables/useCanvasLayout'
import { normalizeColWidths, useNodes } from '@/composables/useNodes'
import type { ContentNode, NodeAttrs } from '@/types/node'

export const resizeHandles = [
  { edge: 'w', vi: 'Cạnh trái', en: 'Left edge' },
  { edge: 'e', vi: 'Cạnh phải', en: 'Right edge' },
  { edge: 's', vi: 'Cạnh dưới', en: 'Bottom edge' },
  { edge: 'nw', vi: 'Góc trên trái', en: 'Top left corner' },
  { edge: 'ne', vi: 'Góc trên phải', en: 'Top right corner' },
  { edge: 'sw', vi: 'Góc dưới trái', en: 'Bottom left corner' },
  { edge: 'se', vi: 'Góc dưới phải', en: 'Bottom right corner' },
] as const

type ResizeEdge = typeof resizeHandles[number]['edge']

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

export function useNodeResize(
  getNode: () => ContentNode,
  shell: Readonly<ShallowRef<HTMLElement | null>>,
  saveAttrs: (attrs: NodeAttrs) => Promise<void>,
) {
  const { nodesById, resizingNodeId, gridResizePreview, saveBatchNodeAttrs, runVisualChange } = useNodes()
  const { deviceAttrs, saveDeviceAttrs } = useCanvasLayout()
  const resizePreview = ref<NodeAttrs | null>(null)
  const resizeHud = ref<string | null>(null)
  let pointerId: number | null = null
  let activeHandle: HTMLElement | null = null

  function measure() {
    const element = shell.value
    const parent = element?.parentElement
    if (!element || !parent) return
    const bounds = element.getBoundingClientRect()
    const parentBounds = parent.getBoundingClientRect()
    const style = getComputedStyle(parent)
    const leftInset = parent.clientLeft + (parseFloat(style.paddingLeft) || 0)
    const rightInset = parseFloat(style.paddingRight) || 0
    const width = Math.max(1, parent.clientWidth - leftInset - rightInset)
    const left = parentBounds.left + leftInset
    const isGrid = style.display === 'grid'
    const trackSizes = isGrid
      ? style.gridTemplateColumns.split(/\s+/).map(parseFloat).filter((n) => Number.isFinite(n) && n > 0)
      : []
    const tracks = trackSizes.length
    const isFlexRow = style.display === 'flex' && style.flexDirection.startsWith('row')
    const columnGap = parseFloat(style.columnGap) || 0
    const track = (width + columnGap) / Math.max(tracks, 1)

    const colStarts: number[] = []
    let acc = 0
    for (let i = 0; i < tracks; i++) {
      colStarts.push(acc)
      acc += trackSizes[i]! + columnGap
    }

    let first = 0
    let span = 1
    if (tracks > 0) {
      const relLeft = bounds.left - left
      const relRight = bounds.right - left
      let bestStartDist = Infinity
      for (let i = 0; i < tracks; i++) {
        const dist = Math.abs(colStarts[i]! - relLeft)
        if (dist < bestStartDist) {
          bestStartDist = dist
          first = i
        }
      }
      let endIdx = first
      let bestEndDist = Infinity
      for (let i = first; i < tracks; i++) {
        const colRight = colStarts[i]! + trackSizes[i]!
        const dist = Math.abs(colRight - relRight)
        if (dist < bestEndDist) {
          bestEndDist = dist
          endIdx = i
        }
      }
      span = clamp(endIdx - first + 1, 1, Math.max(tracks - first, 1))
    }

    let upperLimit = parentBounds.top + parent.clientTop
    for (const sibling of parent.children) {
      if (sibling === element || !(sibling instanceof HTMLElement) || !sibling.dataset.nodeId) continue
      const rect = sibling.getBoundingClientRect()
      if (rect.bottom <= bounds.top) upperLimit = Math.max(upperLimit, rect.bottom)
    }

    const minHeight = element.style.minHeight
    const alignSelf = element.style.alignSelf
    element.style.minHeight = '0'
    if (tracks) element.style.alignSelf = 'start'
    const contentHeight = element.getBoundingClientRect().height
    element.style.minHeight = minHeight
    element.style.alignSelf = alignSelf

    return {
      bounds,
      width,
      left,
      tracks,
      trackSizes,
      colStarts,
      columnGap,
      track,
      first,
      span,
      isFlexRow,
      upperLimit,
      contentHeight,
    }
  }

  type Geometry = NonNullable<ReturnType<typeof measure>>

  function applyBoxWidthDelta(
    attrs: NodeAttrs,
    bounds: DOMRect,
    containerLeft: number,
    containerWidth: number,
    edge: ResizeEdge,
    dx: number,
    allowOffset: boolean,
  ): number | null {
    if (!allowOffset) {
      const minimum = Math.min(containerWidth, 32)
      const nextWidth = clamp(bounds.width + (edge.includes('w') ? -dx : dx), minimum, containerWidth)
      if (Math.abs(nextWidth - bounds.width) < 1) return null
      const widthPct = Math.round((nextWidth / containerWidth) * 1000) / 10
      delete attrs.blockOffset
      if (widthPct >= 99.5) delete attrs.blockWidth
      else attrs.blockWidth = widthPct
      return widthPct
    }

    const start = clamp(bounds.left - containerLeft, 0, containerWidth)
    const end = clamp(bounds.right - containerLeft, start, containerWidth)
    const minimum = Math.min(containerWidth, 28)
    const newStart = edge.includes('w') ? clamp(start + dx, 0, end - minimum) : start
    const newEnd = edge.includes('e') ? clamp(end + dx, newStart + minimum, containerWidth) : end
    if (Math.abs(newStart - start) < 1 && Math.abs(newEnd - end) < 1) return null
    const offsetPct = Math.round((newStart / containerWidth) * 1000) / 10
    const widthPct = Math.round(((newEnd - newStart) / containerWidth) * 1000) / 10
    if (offsetPct <= 0.5 && widthPct >= 99.5) {
      delete attrs.blockOffset
      delete attrs.blockWidth
    } else {
      if (offsetPct > 0.5) attrs.blockOffset = offsetPct
      else delete attrs.blockOffset
      attrs.blockWidth = widthPct
    }
    return widthPct
  }

  function computeResize(
    geometry: Geometry,
    edge: ResizeEdge,
    dx: number,
    dy: number,
  ): { attrs: NodeAttrs; colWidths: number[] | null; hud: string | null } {
    const {
      bounds, width, left, tracks, trackSizes, colStarts, columnGap, track, first, span, isFlexRow, upperLimit, contentHeight,
    } = geometry
    const currentNode = getNode()
    const parentNode = currentNode.parentId ? nodesById.value.get(currentNode.parentId) : undefined
    const attrs = { ...currentNode.attrs }
    let colWidths: number[] | null = null
    const labels: string[] = []

    if (dx !== 0 && (edge.includes('w') || edge.includes('e'))) {
      if (tracks >= 2 && tracks <= 6 && parentNode?.tag === 'grid') {
        const endCol = first + span - 1
        const dividerLeftCol = edge.includes('e') && endCol < tracks - 1
          ? endCol
          : edge.includes('w') && first > 0
            ? first - 1
            : -1

        if (dividerLeftCol >= 0) {
          const totalTrackPx = Math.max(1, trackSizes.reduce((a, b) => a + b, 0))
          const baseWidths = trackSizes.map((px) => (px / totalTrackPx) * 100)
          const deltaPct = (dx / totalTrackPx) * 100
          const minPct = Math.min(20, Math.max(8, (56 / totalTrackPx) * 100))
          const colA = dividerLeftCol
          const colB = dividerLeftCol + 1
          const clamped = clamp(deltaPct, -(baseWidths[colA]! - minPct), baseWidths[colB]! - minPct)
          if (Math.abs(clamped) >= 0.2) {
            baseWidths[colA] = baseWidths[colA]! + clamped
            baseWidths[colB] = baseWidths[colB]! - clamped
            colWidths = normalizeColWidths(tracks, baseWidths)
            labels.push(colWidths.map((w) => `${Math.round(w)}%`).join(' · '))
          }
        } else {
          // Outermost left/right edge of the grid row: resize block width inside its own column cell
          const cellStartPx = colStarts[first] ?? 0
          let cellWidthPx = 0
          for (let i = first; i < first + span && i < tracks; i++) {
            cellWidthPx += trackSizes[i]!
          }
          cellWidthPx += Math.max(0, span - 1) * columnGap
          const pct = applyBoxWidthDelta(attrs, bounds, left + cellStartPx, Math.max(1, cellWidthPx), edge, dx, true)
          if (pct !== null) labels.push(`${Math.round(pct)}%`)
        }
      } else if (tracks > 6) {
        const delta = Math.round(dx / track)
        const end = first + span
        const start = edge.includes('w') ? clamp(first + delta, 0, end - 1) : first
        const newEnd = edge.includes('e') ? clamp(end + delta, start + 1, tracks) : end
        if (start !== first || newEnd !== end) {
          attrs.colStart = start + 1
          attrs.colSpan = newEnd - start
          labels.push(`${attrs.colSpan}/${tracks}`)
        }
      } else {
        const pct = applyBoxWidthDelta(attrs, bounds, left, width, edge, dx, !isFlexRow)
        if (pct !== null) labels.push(`${Math.round(pct)}%`)
      }
    }

    if (dy !== 0 && (edge.includes('n') || edge.includes('s'))) {
      const top = edge.includes('n')
      const minimum = Math.max(24, Math.ceil(contentHeight))
      const maximum = top ? bounds.bottom - upperLimit : Math.max(1200, bounds.height)
      if (maximum >= minimum) {
        const height = Math.round(clamp(bounds.height + (top ? -dy : dy), minimum, maximum))
        if (Math.abs(height - bounds.height) >= 1) {
          attrs.minHeight = height
          if (top) attrs.blockTop = Math.round((attrs.blockTop ?? 0) + bounds.height - height)
          labels.push(`${height}px`)
        }
      }
    }

    return { attrs, colWidths, hud: labels.length ? labels.join(' × ') : null }
  }

  let gesture: { geometry: Geometry; edge: ResizeEdge; x: number; y: number } | null = null

  function startResize(event: PointerEvent, edge: ResizeEdge) {
    if (event.button !== 0 || resizingNodeId.value) return
    const geometry = measure()
    if (!geometry) return
    event.preventDefault()
    activeHandle = event.currentTarget as HTMLElement
    pointerId = event.pointerId
    activeHandle.setPointerCapture(pointerId)
    resizingNodeId.value = getNode().id
    gesture = { geometry, edge, x: event.clientX, y: event.clientY }
  }

  function previewResize(event: PointerEvent) {
    if (!gesture || pointerId !== event.pointerId) return
    const { geometry, edge, x, y } = gesture
    const currentNode = getNode()
    const result = computeResize(geometry, edge, event.clientX - x, event.clientY - y)
    resizePreview.value = result.attrs
    resizeHud.value = result.hud
    if (result.colWidths && currentNode.parentId) {
      gridResizePreview.value = { id: currentNode.parentId, colWidths: result.colWidths }
    } else {
      gridResizePreview.value = null
    }
  }

  function endGesture() {
    if (!gesture) return
    const handle = activeHandle
    const pointer = pointerId
    gesture = null
    pointerId = null
    activeHandle = null
    resizingNodeId.value = null
    resizeHud.value = null
    if (pointer !== null && handle?.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer)
  }

  function cancelResize() {
    if (!gesture) return
    resizePreview.value = null
    gridResizePreview.value = null
    endGesture()
  }

  async function finishResize(event: PointerEvent) {
    if (!gesture || pointerId !== event.pointerId) return
    previewResize(event)
    const attrs = resizePreview.value
    const pendingGrid = gridResizePreview.value
    const currentNode = getNode()
    const parentNode = currentNode.parentId ? nodesById.value.get(currentNode.parentId) : undefined
    endGesture()

    const nodeChanged = !!attrs && JSON.stringify(attrs) !== JSON.stringify(currentNode.attrs)
    const gridChanged = !!pendingGrid && !!parentNode && parentNode.id === pendingGrid.id

    if (nodeChanged || gridChanged) {
      await runVisualChange(async () => {
        if (gridChanged && parentNode && nodeChanged && attrs) {
          const parentDraft = { ...deviceAttrs(parentNode.attrs, true), colWidths: pendingGrid.colWidths }
          const nextParentAttrs = saveDeviceAttrs(parentNode.attrs, parentDraft, true)
          const nextNodeAttrs = saveDeviceAttrs(currentNode.attrs, attrs, currentNode.tag === 'grid')
          await saveBatchNodeAttrs([
            { id: parentNode.id, attrs: nextParentAttrs },
            { id: currentNode.id, attrs: nextNodeAttrs },
          ])
        } else if (gridChanged && parentNode) {
          const parentDraft = { ...deviceAttrs(parentNode.attrs, true), colWidths: pendingGrid.colWidths }
          const nextParentAttrs = saveDeviceAttrs(parentNode.attrs, parentDraft, true)
          await saveBatchNodeAttrs([{ id: parentNode.id, attrs: nextParentAttrs }])
        } else if (nodeChanged && attrs) {
          await saveAttrs(attrs)
        }
      })
    }
    resizePreview.value = null
    gridResizePreview.value = null
  }

  async function resizeWithKeys(event: KeyboardEvent, edge: ResizeEdge) {
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    }
    const direction = directions[event.key]
    if (!direction) return
    event.preventDefault()
    const geometry = measure()
    if (!geometry) return
    const stepX = geometry.tracks > 6 ? geometry.track : Math.max(12, Math.round(geometry.width * 0.025))
    const result = computeResize(geometry, edge, direction[0] * stepX, direction[1] * 12)
    const currentNode = getNode()
    const parentNode = currentNode.parentId ? nodesById.value.get(currentNode.parentId) : undefined
    const nodeChanged = JSON.stringify(result.attrs) !== JSON.stringify(currentNode.attrs)
    const gridChanged = !!result.colWidths && !!parentNode
    if (nodeChanged || gridChanged) {
      await runVisualChange(async () => {
        if (gridChanged && parentNode && result.colWidths && nodeChanged) {
          const parentDraft = { ...deviceAttrs(parentNode.attrs, true), colWidths: result.colWidths }
          const nextParentAttrs = saveDeviceAttrs(parentNode.attrs, parentDraft, true)
          const nextNodeAttrs = saveDeviceAttrs(currentNode.attrs, result.attrs, currentNode.tag === 'grid')
          await saveBatchNodeAttrs([
            { id: parentNode.id, attrs: nextParentAttrs },
            { id: currentNode.id, attrs: nextNodeAttrs },
          ])
        } else if (gridChanged && parentNode && result.colWidths) {
          const parentDraft = { ...deviceAttrs(parentNode.attrs, true), colWidths: result.colWidths }
          await saveBatchNodeAttrs([{ id: parentNode.id, attrs: saveDeviceAttrs(parentNode.attrs, parentDraft, true) }])
        } else if (nodeChanged) {
          await saveAttrs(result.attrs)
        }
      })
    }
  }

  onBeforeUnmount(cancelResize)
  return { resizePreview, resizeHud, startResize, previewResize, finishResize, cancelResize, resizeWithKeys }
}
