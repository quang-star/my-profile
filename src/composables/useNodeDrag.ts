import { onBeforeUnmount, type Ref } from 'vue'
import { useNodes, type NodePlacement } from '@/composables/useNodes'
import type { ContentNode } from '@/types/node'

let activeMoveNodeId: string | null = null

function hasDescendant(list: ContentNode[], id: string): boolean {
  return list.some((n) => n.id === id || (n.children?.length ? hasDescendant(n.children, id) : false))
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function useNodeDrag(options: {
  getNode: () => ContentNode
  selected: Ref<boolean>
  layoutLocked: Ref<boolean>
  siblings: Ref<ContentNode[]>
  siblingIndex: Ref<number>
  onBeforeDrag?: () => void
}) {
  const {
    editMode,
    nodesById,
    canvasNodeId,
    draggedNodeId,
    dragPointer,
    dropTarget,
    canMoveNode,
    canJoinRow,
    moveNode,
    moveIntoRow,
    runVisualChange,
  } = useNodes()

  let moveGesture: { pointer: number; handle: HTMLElement; x: number; y: number } | null = null
  let lastPointer: { x: number; y: number } | null = null
  let autoScrollFrame: number | null = null

  function isDescendantOf(nodeId: string, ancestorId: string): boolean {
    let current = nodesById.value.get(nodeId)
    while (current?.parentId) {
      if (current.parentId === ancestorId) return true
      current = nodesById.value.get(current.parentId)
    }
    return false
  }

  function dropPlacement(id: string, fraction: number) {
    let before = fraction < 0.5
    const position = options.siblings.value.findIndex((item) => item.id === id)
    const source = options.siblingIndex.value
    if (position >= 0 && source >= 0) {
      if (position === source + 1 || position === source - 1 || (fraction > 0.25 && fraction < 0.75)) {
        before = position < source
      }
    }
    return before ? ('before' as const) : ('after' as const)
  }

  function findDirectChildShells(containerEl: HTMLElement, containerId: string, excludeId: string) {
    const result: { el: HTMLElement; id: string; rect: DOMRect }[] = []
    const candidates = containerEl.querySelectorAll<HTMLElement>('[data-node-id]')
    for (const el of candidates) {
      const id = el.dataset.nodeId
      if (!id || id === excludeId) continue
      const node = nodesById.value.get(id)
      if (node?.parentId === containerId) {
        result.push({ el, id, rect: el.getBoundingClientRect() })
      }
    }
    return result
  }

  function resolveContainerGapOrSide(
    containerEl: HTMLElement,
    containerNode: ContentNode,
    current: ContentNode,
    clientX: number,
    clientY: number,
  ): { id: string; placement: NodePlacement; edge: string } | null {
    if (!['section', 'card'].includes(containerNode.tag) || containerNode.attrs.stackDirection === 'row') {
      return null
    }
    const children = findDirectChildShells(containerEl, containerNode.id, current.id)
    if (!children.length) return null

    // 1. Check horizontal empty space to the left/right of a child at the same vertical band
    for (const child of children) {
      if (clientY >= child.rect.top - 8 && clientY <= child.rect.bottom + 8) {
        if (clientX <= child.rect.left + 8 && canJoinRow(current.id, child.id)) {
          return { id: child.id, placement: 'row-before', edge: 'left' }
        }
        if (clientX >= child.rect.right - 8 && canJoinRow(current.id, child.id)) {
          return { id: child.id, placement: 'row-after', edge: 'right' }
        }
      }
    }

    // 2. Snap vertical gaps between stacked children to before/after nearest child instead of bottom of container
    const first = children[0]!
    if (clientY < first.rect.top + first.rect.height * 0.5) {
      if (canMoveNode(current.id, first.id, 'before')) {
        return { id: first.id, placement: 'before', edge: 'top' }
      }
    }
    for (let i = 0; i < children.length - 1; i++) {
      const upper = children[i]!
      const lower = children[i + 1]!
      if (clientY >= upper.rect.bottom - 4 && clientY <= lower.rect.top + 4) {
        const midY = (upper.rect.bottom + lower.rect.top) / 2
        if (clientY < midY && canMoveNode(current.id, upper.id, 'after')) {
          return { id: upper.id, placement: 'after', edge: 'bottom' }
        }
        if (canMoveNode(current.id, lower.id, 'before')) {
          return { id: lower.id, placement: 'before', edge: 'top' }
        }
      }
    }
    const last = children[children.length - 1]!
    if (clientY >= last.rect.top + last.rect.height * 0.5 && canMoveNode(current.id, last.id, 'after')) {
      return { id: last.id, placement: 'after', edge: 'bottom' }
    }
    return null
  }

  function resolveDropTarget(clientX: number, clientY: number) {
    const current = options.getNode()
    const prevDrop = dropTarget.value
    dropTarget.value = null

    let hit = document.elementFromPoint(clientX, clientY)
    const inside = hit?.closest<HTMLElement>('[data-drop-inside]')?.dataset.dropInside
    if (inside && canMoveNode(current.id, inside, 'inside')) {
      dropTarget.value = { id: inside, placement: 'inside', edge: 'inside' }
      return
    }

    // Guard: prevent inner content of an external Card from hijacking side-by-side / card-level drops
    if (hit) {
      let probe: Element | null = hit
      while (probe) {
        const cardShell: HTMLElement | null = probe.closest<HTMLElement>('[data-node-id]')
        const cardId = cardShell?.dataset.nodeId
        if (!cardShell || !cardId) break
        const cardNode = nodesById.value.get(cardId)
        if (
          cardNode?.tag === 'card' &&
          cardId !== current.id &&
          !isDescendantOf(current.id, cardId) &&
          !hasDescendant(current.children, cardId)
        ) {
          const cardRect = cardShell.getBoundingClientRect()
          if (canJoinRow(current.id, cardId)) {
            const ratio = current.tag === 'card' ? 0.32 : 0.24
            const stickyRatio = prevDrop && prevDrop.id === cardId && (prevDrop.placement === 'row-before' || prevDrop.placement === 'row-after')
              ? ratio + 0.07
              : ratio
            const sideZone = clamp(cardRect.width * stickyRatio, 36, 156)
            if (clientX - cardRect.left <= sideZone) {
              dropTarget.value = { id: cardId, placement: 'row-before', edge: 'left' }
              return
            }
            if (cardRect.right - clientX <= sideZone) {
              dropTarget.value = { id: cardId, placement: 'row-after', edge: 'right' }
              return
            }
          }
          // Dragging a Card/Grid over another Card should reorder around the Card, not nest inside its text children
          if (current.tag === 'card' || current.tag === 'grid') {
            hit = cardShell
            break
          }
        }
        probe = cardShell.parentElement
      }
    }

    while (hit) {
      const target = hit.closest<HTMLElement>('[data-node-id]')
      const id = target?.dataset.nodeId
      if (!target || !id) return
      const targetNode = nodesById.value.get(id)
      if (!targetNode) return

      // If pointer landed directly on a vertical Section / Card background or gap, resolve adjacent child first
      const gapMatch = resolveContainerGapOrSide(target, targetNode, current, clientX, clientY)
      if (gapMatch) {
        dropTarget.value = gapMatch
        return
      }

      const bounds = target.getBoundingClientRect()
      const style = target.parentElement ? getComputedStyle(target.parentElement) : null
      const horizontal = (style?.display === 'flex' && style.flexDirection === 'row') ||
        (style?.display === 'grid' && style.gridTemplateColumns.split(' ').length > 1)
      const relX = (clientX - bounds.left) / Math.max(bounds.width, 1)
      const relY = (clientY - bounds.top) / Math.max(bounds.height, 1)

      // Allow breaking out above or below a horizontal row (Grid / horizontal Card) via its top/bottom edge
      if (horizontal && targetNode.parentId) {
        const rowParentEl = target.parentElement?.closest<HTMLElement>('[data-node-id]')
        const rowParentId = rowParentEl?.dataset.nodeId
        if (rowParentEl && rowParentId === targetNode.parentId) {
          const rowRect = rowParentEl.getBoundingClientRect()
          const breakBand = clamp(rowRect.height * 0.16, 10, 22)
          if (clientY - rowRect.top <= breakBand && canMoveNode(current.id, rowParentId, 'before')) {
            dropTarget.value = { id: rowParentId, placement: 'before', edge: 'top' }
            return
          }
          if (rowRect.bottom - clientY <= breakBand && canMoveNode(current.id, rowParentId, 'after')) {
            dropTarget.value = { id: rowParentId, placement: 'after', edge: 'bottom' }
            return
          }
        }
      }

      // Side-by-side row pairing (with hysteresis to prevent flicker on pointer release)
      if (!horizontal && canJoinRow(current.id, id)) {
        const baseZone = clamp(bounds.width * 0.28, 40, 148)
        const leftZone = prevDrop && prevDrop.id === id && prevDrop.placement === 'row-before'
          ? clamp(bounds.width * 0.35, 52, 180)
          : baseZone
        const rightZone = prevDrop && prevDrop.id === id && prevDrop.placement === 'row-after'
          ? clamp(bounds.width * 0.35, 52, 180)
          : baseZone

        if (clientX - bounds.left <= leftZone) {
          dropTarget.value = { id, placement: 'row-before', edge: 'left' }
          return
        }
        if (bounds.right - clientX <= rightZone) {
          dropTarget.value = { id, placement: 'row-after', edge: 'right' }
          return
        }
      }

      const fraction = horizontal ? relX : relY
      const placement = dropPlacement(id, fraction)
      if (canMoveNode(current.id, id, placement)) {
        const before = placement === 'before'
        dropTarget.value = {
          id,
          placement,
          edge: horizontal ? (before ? 'left' : 'right') : (before ? 'top' : 'bottom'),
        }
        return
      }
      if (canMoveNode(current.id, id, 'inside')) {
        dropTarget.value = { id, placement: 'inside', edge: 'inside' }
        return
      }
      hit = target.parentElement
    }
  }

  function stopAutoScroll() {
    if (autoScrollFrame !== null) {
      cancelAnimationFrame(autoScrollFrame)
      autoScrollFrame = null
    }
  }

  function runAutoScroll() {
    autoScrollFrame = null
    if (!draggedNodeId.value || !lastPointer) return
    const topEdge = 88
    const bottomEdge = window.innerHeight - 68
    let deltaY = 0
    if (lastPointer.y < topEdge) {
      deltaY = -Math.ceil(((topEdge - lastPointer.y) / topEdge) * 16)
    } else if (lastPointer.y > bottomEdge) {
      deltaY = Math.ceil(((lastPointer.y - bottomEdge) / 68) * 16)
    }
    if (deltaY !== 0) {
      const beforeScroll = window.scrollY
      window.scrollBy(0, deltaY)
      if (window.scrollY !== beforeScroll) {
        resolveDropTarget(lastPointer.x, lastPointer.y)
      }
      autoScrollFrame = requestAnimationFrame(runAutoScroll)
    }
  }

  function updateMove(event: PointerEvent) {
    if (moveGesture?.pointer !== event.pointerId) return
    const current = options.getNode()
    if (!draggedNodeId.value) {
      if (Math.hypot(event.clientX - moveGesture.x, event.clientY - moveGesture.y) < 5) return
      options.onBeforeDrag?.()
      canvasNodeId.value = current.id
      if (event.type === 'pointermove' && !moveGesture.handle.hasPointerCapture(event.pointerId)) {
        moveGesture.handle.setPointerCapture(event.pointerId)
      }
    }
    draggedNodeId.value = current.id
    lastPointer = { x: event.clientX, y: event.clientY }
    dragPointer.value = lastPointer
    resolveDropTarget(event.clientX, event.clientY)

    if (autoScrollFrame === null && (event.clientY < 88 || event.clientY > window.innerHeight - 68)) {
      autoScrollFrame = requestAnimationFrame(runAutoScroll)
    }
  }

  function cancelPointerMove(event: PointerEvent) {
    if (moveGesture?.pointer === event.pointerId) cancelMove()
  }

  function cancelMove() {
    stopAutoScroll()
    lastPointer = null
    if (!moveGesture) return
    const { handle, pointer } = moveGesture
    moveGesture = null
    activeMoveNodeId = null
    draggedNodeId.value = null
    dragPointer.value = null
    dropTarget.value = null
    window.removeEventListener('pointermove', updateMove)
    window.removeEventListener('pointerup', finishMove)
    window.removeEventListener('pointercancel', cancelPointerMove)
    window.removeEventListener('blur', cancelMove)
    if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer)
  }

  async function finishMove(event: PointerEvent) {
    if (moveGesture?.pointer !== event.pointerId) return
    updateMove(event)
    const target = dropTarget.value
    const currentId = options.getNode().id
    cancelMove()
    if (!target) return
    if (target.placement === 'row-before' || target.placement === 'row-after') {
      await moveIntoRow(currentId, target.id, target.placement === 'row-before' ? 'before' : 'after')
    } else {
      await runVisualChange(() => moveNode(currentId, target.id, target.placement))
    }
  }

  function startMove(event: PointerEvent, fromHandle = false) {
    if (
      !editMode.value ||
      event.button !== 0 ||
      !event.isPrimary ||
      options.layoutLocked.value ||
      moveGesture ||
      activeMoveNodeId !== null
    ) {
      return
    }
    const handle = event.currentTarget as HTMLElement
    if (fromHandle) {
      event.preventDefault()
      handle.setPointerCapture(event.pointerId)
    } else {
      const target = event.target
      if (
        event.pointerType === 'touch' ||
        !(target instanceof Element) ||
        target.closest('[data-editor-control], button, input, select, textarea, [contenteditable="true"]')
      ) {
        return
      }
      if (target.closest('[data-node-id]') !== handle) return
    }
    activeMoveNodeId = options.getNode().id
    moveGesture = { pointer: event.pointerId, handle, x: event.clientX, y: event.clientY }
    window.addEventListener('pointermove', updateMove)
    window.addEventListener('pointerup', finishMove)
    window.addEventListener('pointercancel', cancelPointerMove)
    window.addEventListener('blur', cancelMove)
  }

  onBeforeUnmount(cancelMove)

  return {
    startMove,
    cancelMove,
    isDraggingGesture: () => !!moveGesture,
  }
}
