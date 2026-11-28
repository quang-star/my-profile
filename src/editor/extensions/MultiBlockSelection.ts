import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import {
  MULTI_SELECT_KEEP_META,
  clearMultiSelection,
  deleteSelectedBlocks,
  getCursorBlockPos,
  multiSelectAnchorPos,
  multiSelectPreviewAction,
  multiSelectedPositions,
  resolveSelectableBlock,
  selectBlockRange,
  selectSingleBlock,
  stepMultiSelection,
  toggleBlockSelection,
} from '@/editor/editorState'

const multiBlockSelectionPluginKey = new PluginKey<DecorationSet>('multiBlockSelection')

function buildDecorations(doc: ProseMirrorNode, isEditable: boolean): DecorationSet {
  if (!isEditable || multiSelectedPositions.value.length === 0) {
    return DecorationSet.empty
  }

  const decorations: Decoration[] = []
  const preview = multiSelectPreviewAction.value

  for (const rawPos of multiSelectedPositions.value) {
    const resolved = resolveSelectableBlock(doc, rawPos)
    if (!resolved) continue
    const classes = ['cv-multi-selected']
    if (preview === 'merge') {
      classes.push('cv-multi-preview-merge')
    } else if (preview === 'unwrap' && resolved.node.type.name === 'boxBlock') {
      classes.push('cv-multi-preview-unwrap')
    }
    decorations.push(
      Decoration.node(resolved.pos, resolved.endPos, {
        class: classes.join(' '),
      }),
    )
  }

  return DecorationSet.create(doc, decorations)
}

function resolvePosFromEvent(view: EditorView, event: MouseEvent): number | null {
  const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (coords && typeof coords.pos === 'number') {
    return coords.pos
  }
  const target = event.target as HTMLElement | null
  if (!target) return null
  try {
    return view.posAtDOM(target, 0)
  } catch {
    return null
  }
}

export const MultiBlockSelection = Extension.create({
  name: 'multiBlockSelection',

  addProseMirrorPlugins() {
    const editor = this.editor

    return [
      new Plugin<DecorationSet>({
        key: multiBlockSelectionPluginKey,
        state: {
          init(_, state) {
            return buildDecorations(state.doc, editor.isEditable)
          },
          apply(tr, _, __, newState) {
            if (tr.docChanged && !tr.getMeta(MULTI_SELECT_KEEP_META) && multiSelectedPositions.value.length > 0) {
              multiSelectedPositions.value = []
              multiSelectAnchorPos.value = null
              multiSelectPreviewAction.value = 'none'
            }
            return buildDecorations(newState.doc, editor.isEditable)
          },
        },
        props: {
          decorations(state) {
            return this.getState(state) ?? DecorationSet.empty
          },
          handleDOMEvents: {
            mousedown(view, event) {
              if (!editor.isEditable) return false
              const target = event.target as HTMLElement | null
              if (!target) return false

              if (
                target.closest(
                  'button, input, textarea, select, [data-editor-control], [data-bubble-menu], .cv-block-bar, [data-block-select]',
                )
              ) {
                return false
              }

              const isCtrlOrMeta = event.ctrlKey || event.metaKey
              const isShiftInBlockMode = event.shiftKey && multiSelectedPositions.value.length > 0

              if (isCtrlOrMeta || isShiftInBlockMode) {
                const rawPos = resolvePosFromEvent(view, event)
                if (rawPos === null) return false
                const block = resolveSelectableBlock(view.state.doc, rawPos)
                if (!block) return false

                event.preventDefault()
                event.stopPropagation()

                if (isShiftInBlockMode) {
                  const anchor = multiSelectAnchorPos.value ?? multiSelectedPositions.value[0]!
                  selectBlockRange(editor, anchor, block.pos)
                } else {
                  toggleBlockSelection(editor, block.pos)
                }
                return true
              }

              if (!event.shiftKey && multiSelectedPositions.value.length > 0) {
                clearMultiSelection(editor)
              }
              return false
            },
            keydown(_view, event) {
              if (!editor.isEditable) return false
              const activeTag = (document.activeElement as HTMLElement | null)?.tagName
              const isTypingField = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT'

              if (event.key === 'Escape') {
                if (multiSelectedPositions.value.length > 0) {
                  event.preventDefault()
                  clearMultiSelection(editor)
                  return true
                }
                if (!isTypingField) {
                  const cursorBlockPos = getCursorBlockPos(editor)
                  if (cursorBlockPos !== null) {
                    event.preventDefault()
                    selectSingleBlock(editor, cursorBlockPos)
                    return true
                  }
                }
              }

              if (multiSelectedPositions.value.length > 0 && !isTypingField) {
                if (event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                  event.preventDefault()
                  stepMultiSelection(editor, event.key === 'ArrowUp' ? -1 : 1)
                  return true
                }
                if (event.key === 'Backspace' || event.key === 'Delete') {
                  event.preventDefault()
                  deleteSelectedBlocks(editor)
                  return true
                }
              }

              return false
            },
          },
        },
      }),
    ]
  },
})
