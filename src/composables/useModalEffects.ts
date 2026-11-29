import { onUnmounted, watch, type Ref } from 'vue'

interface ModalEntry {
  id: symbol
  onClose: () => void
}

const modalStack: ModalEntry[] = []
let listenerAttached = false

function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || modalStack.length === 0) return
  const top = modalStack[modalStack.length - 1]
  if (!top) return
  event.preventDefault()
  event.stopPropagation()
  top.onClose()
}

function syncGlobalEffects() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (modalStack.length > 0) {
    document.body.style.overflow = 'hidden'
    if (!listenerAttached) {
      window.addEventListener('keydown', handleGlobalKeydown, true)
      listenerAttached = true
    }
  } else {
    document.body.style.overflow = ''
    if (listenerAttached) {
      window.removeEventListener('keydown', handleGlobalKeydown, true)
      listenerAttached = false
    }
  }
}

export function useModalEffects(isOpen: Ref<boolean>, onClose: () => void) {
  const id = Symbol('modal')

  function pushModal() {
    if (modalStack.some((entry) => entry.id === id)) return
    modalStack.push({ id, onClose })
    syncGlobalEffects()
  }

  function removeModal() {
    const idx = modalStack.findIndex((entry) => entry.id === id)
    if (idx >= 0) {
      modalStack.splice(idx, 1)
      syncGlobalEffects()
    }
  }

  watch(
    isOpen,
    (open) => {
      if (open) pushModal()
      else removeModal()
    },
    { immediate: true },
  )

  onUnmounted(() => {
    removeModal()
  })
}
