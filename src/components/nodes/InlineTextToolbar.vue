<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Bold, Code, Eraser, Highlighter, Italic, Link2, List, ListOrdered, Palette, Strikethrough, Tag, Underline,
} from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'
import type { Locale } from '@/types/profile'

const props = defineProps<{
  textElement: HTMLElement | null
  nodeTag: string
  saving: boolean
  emptyLangs: { vi: boolean; en: boolean }
}>()

const emit = defineEmits<{
  save: []
  cancel: []
  input: []
  switchLocale: [lang: Locale]
}>()

const { isVi, contentLocale, pageLocaleOverride } = useI18n()

const showRichTools = computed(() => ['text', 'list', 'heading'].includes(props.nodeTag))
const inlineTagOpen = ref(false)
const inlineTagText = ref('')
const inlineTagColor = ref<'blue' | 'emerald' | 'indigo' | 'amber' | 'sky' | 'rose' | 'slate'>('blue')
const linkPopoverOpen = ref(false)
const linkUrl = ref('https://')
const linkError = ref('')
const inlineTextColor = ref('#18181b')
const inlineHighlightColor = ref('#fef08a')

const linkInputRef = ref<HTMLInputElement | null>(null)
const tagInputRef = ref<HTMLInputElement | null>(null)

const inlineTagColors = [
  { id: 'blue', dot: '#2563eb' },
  { id: 'indigo', dot: '#6366f1' },
  { id: 'amber', dot: '#f59e0b' },
  { id: 'sky', dot: '#0ea5e9' },
  { id: 'rose', dot: '#f43f5e' },
  { id: 'emerald', dot: '#10b981' },
  { id: 'slate', dot: '#64748b' },
] as const

let savedRange: Range | null = null

function captureSelection() {
  const el = props.textElement
  if (!el) return
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  if (el.contains(range.commonAncestorContainer)) {
    savedRange = range.cloneRange()
  }
}

function restoreSelection(): Selection | null {
  const el = props.textElement
  if (!el) return null
  el.focus({ preventScroll: true })
  const sel = window.getSelection()
  if (sel && savedRange && el.contains(savedRange.commonAncestorContainer)) {
    sel.removeAllRanges()
    sel.addRange(savedRange.cloneRange())
  }
  return sel
}

function syncSavedRange() {
  const el = props.textElement
  const sel = window.getSelection()
  if (el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
    savedRange = sel.getRangeAt(0).cloneRange()
  }
}

watch(
  () => props.textElement,
  () => {
    savedRange = null
    linkPopoverOpen.value = false
    inlineTagOpen.value = false
    linkError.value = ''
  },
)

onMounted(() => {
  document.addEventListener('selectionchange', captureSelection)
  captureSelection()
})

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', captureSelection)
})

function execInlineFormat(command: string, value?: string) {
  const el = props.textElement
  if (!el) return
  restoreSelection()
  document.execCommand(command, false, value)
  syncSavedRange()
  emit('input')
}

function applyColor(command: 'foreColor' | 'hiliteColor', color: string) {
  const el = props.textElement
  if (!el) return
  if (command === 'foreColor') inlineTextColor.value = color
  else inlineHighlightColor.value = color

  restoreSelection()
  try {
    document.execCommand('styleWithCSS', false, 'true')
  } catch {
    // Ignore if browser does not support styleWithCSS
  }
  document.execCommand(command, false, color)
  syncSavedRange()
  emit('input')
}

function insertInlineCode() {
  const el = props.textElement
  if (!el) return
  const sel = restoreSelection()
  const selectedText = sel?.toString().trim() || 'code'
  const escaped = selectedText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  document.execCommand('insertHTML', false, `<code>${escaped}</code>&nbsp;`)
  syncSavedRange()
  emit('input')
}

function findAnchorAncestor(node: Node | null, root: HTMLElement): HTMLAnchorElement | null {
  let curr: Node | null = node
  while (curr && curr !== root) {
    if (curr instanceof HTMLAnchorElement) return curr
    curr = curr.parentNode
  }
  return null
}

async function toggleLinkPopover() {
  captureSelection()
  inlineTagOpen.value = false
  linkError.value = ''
  if (linkPopoverOpen.value) {
    linkPopoverOpen.value = false
    return
  }
  const el = props.textElement
  const existingAnchor = el && savedRange ? findAnchorAncestor(savedRange.commonAncestorContainer, el) : null
  linkUrl.value = existingAnchor?.getAttribute('href') || 'https://'
  linkPopoverOpen.value = true
  await nextTick()
  linkInputRef.value?.focus()
  linkInputRef.value?.select()
}

function normalizeSafeUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/[\u0000-\u001F\u007F]/g, '')
  if (!trimmed) return null
  if (/^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(trimmed)) {
    return trimmed
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return null
  }
  return `https://${trimmed}`
}

function applyInlineLink() {
  const safeUrl = normalizeSafeUrl(linkUrl.value)
  if (!safeUrl) {
    linkError.value = isVi.value
      ? 'URL không hợp lệ. Chỉ hỗ trợ https://, http://, mailto:, tel:, # hoặc /.'
      : 'Invalid URL. Only https://, http://, mailto:, tel:, # or / are allowed.'
    return
  }

  const el = props.textElement
  if (!el) return
  const sel = restoreSelection()
  const isExternal = /^https?:\/\//i.test(safeUrl)

  if (!sel || sel.isCollapsed) {
    const escapedUrl = safeUrl
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
    const attrs = isExternal ? `href="${escapedUrl}" target="_blank" rel="noopener noreferrer"` : `href="${escapedUrl}"`
    document.execCommand('insertHTML', false, `<a ${attrs}>${escapedUrl}</a>`)
  } else {
    document.execCommand('createLink', false, safeUrl)
    const anchor = sel.rangeCount > 0 ? findAnchorAncestor(sel.getRangeAt(0).commonAncestorContainer, el) : null
    if (anchor) {
      if (isExternal) {
        anchor.setAttribute('target', '_blank')
        anchor.setAttribute('rel', 'noopener noreferrer')
      } else {
        anchor.removeAttribute('target')
        anchor.removeAttribute('rel')
      }
    }
  }

  syncSavedRange()
  emit('input')
  linkError.value = ''
  linkPopoverOpen.value = false
}

async function toggleInlineTagMenu() {
  captureSelection()
  linkPopoverOpen.value = false
  linkError.value = ''
  if (inlineTagOpen.value) {
    inlineTagOpen.value = false
    return
  }
  inlineTagText.value = savedRange?.toString().trim() || ''
  inlineTagOpen.value = true
  await nextTick()
  tagInputRef.value?.focus()
}

function applyInlineTag() {
  const label = inlineTagText.value.trim()
  const el = props.textElement
  if (!label || !el) return
  restoreSelection()
  const escaped = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  document.execCommand(
    'insertHTML',
    false,
    `<span class="inline-tag" data-color="${inlineTagColor.value}">${escaped}</span>&nbsp;`,
  )
  syncSavedRange()
  emit('input')
  inlineTagText.value = ''
  inlineTagOpen.value = false
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-0.5">
    <!-- Language switcher VI | EN with empty translation dot -->
    <span
      v-if="pageLocaleOverride"
      class="mr-1 inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700"
      :title="isVi ? 'Trang đang khóa một ngôn ngữ' : 'Page is locked to a single language'"
    >
      {{ pageLocaleOverride.toUpperCase() }}
    </span>
    <div
      v-else
      class="mr-1 inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5"
      role="group"
      :aria-label="isVi ? 'Ngôn ngữ nội dung' : 'Content language'"
    >
      <button
        v-for="lang in (['vi', 'en'] as const)"
        :key="lang"
        type="button"
        class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase transition-colors"
        :class="contentLocale === lang ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-900'"
        :aria-pressed="contentLocale === lang"
        :disabled="saving"
        @mousedown.prevent="emit('switchLocale', lang)"
      >
        <span>{{ lang }}</span>
        <span
          v-if="emptyLangs[lang]"
          class="h-1.5 w-1.5 rounded-full bg-amber-500"
          :title="isVi ? `Chưa có nội dung ${lang.toUpperCase()}` : `Empty ${lang.toUpperCase()} content`"
        />
      </button>
    </div>

    <template v-if="showRichTools">
      <button type="button" class="node-tool font-bold" :title="isVi ? 'In đậm' : 'Bold'" @mousedown.prevent="execInlineFormat('bold')">
        <Bold class="size-3.5" />
      </button>
      <button type="button" class="node-tool" :title="isVi ? 'In nghiêng' : 'Italic'" @mousedown.prevent="execInlineFormat('italic')">
        <Italic class="size-3.5" />
      </button>
      <button type="button" class="node-tool" :title="isVi ? 'Gạch chân' : 'Underline'" @mousedown.prevent="execInlineFormat('underline')">
        <Underline class="size-3.5" />
      </button>
      <button type="button" class="node-tool" :title="isVi ? 'Gạch ngang' : 'Strikethrough'" @mousedown.prevent="execInlineFormat('strikeThrough')">
        <Strikethrough class="size-3.5" />
      </button>
      <button type="button" class="node-tool" title="Code" @mousedown.prevent="insertInlineCode">
        <Code class="size-3.5" />
      </button>
      <button v-if="nodeTag !== 'heading'" type="button" class="node-tool" :title="isVi ? 'Danh sách chấm' : 'Bullet list'" @mousedown.prevent="execInlineFormat('insertUnorderedList')">
        <List class="size-3.5" />
      </button>
      <button v-if="nodeTag !== 'heading'" type="button" class="node-tool" :title="isVi ? 'Danh sách số' : 'Numbered list'" @mousedown.prevent="execInlineFormat('insertOrderedList')">
        <ListOrdered class="size-3.5" />
      </button>

      <label
        class="node-tool inline-flex cursor-pointer items-center gap-0.5"
        :title="isVi ? 'Màu chữ' : 'Text color'"
        @mousedown="captureSelection"
      >
        <Palette class="size-3.5" />
        <input
          :value="inlineTextColor"
          type="color"
          class="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
          @input="applyColor('foreColor', ($event.target as HTMLInputElement).value)"
          @change="applyColor('foreColor', ($event.target as HTMLInputElement).value)"
        />
      </label>

      <label
        class="node-tool inline-flex cursor-pointer items-center gap-0.5"
        :title="isVi ? 'Tô nền chữ' : 'Highlight'"
        @mousedown="captureSelection"
      >
        <Highlighter class="size-3.5" />
        <input
          :value="inlineHighlightColor"
          type="color"
          class="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
          @input="applyColor('hiliteColor', ($event.target as HTMLInputElement).value)"
          @change="applyColor('hiliteColor', ($event.target as HTMLInputElement).value)"
        />
      </label>

      <button
        type="button"
        class="node-tool"
        :class="{ 'bg-blue-50 text-blue-700': linkPopoverOpen }"
        :title="isVi ? 'Chèn liên kết' : 'Insert link'"
        @mousedown.prevent="toggleLinkPopover"
      >
        <Link2 class="size-3.5" />
      </button>

      <button
        type="button"
        class="node-tool inline-flex items-center gap-0.5 text-blue-700"
        :class="{ 'bg-blue-50': inlineTagOpen }"
        :title="isVi ? 'Chèn thẻ trong chữ' : 'Insert inline tag'"
        @mousedown.prevent="toggleInlineTagMenu"
      >
        <Tag class="size-3.5" />
      </button>

      <button type="button" class="node-tool" :title="isVi ? 'Xóa định dạng' : 'Clear formatting'" @mousedown.prevent="execInlineFormat('removeFormat')">
        <Eraser class="size-3.5" />
      </button>

      <span class="mx-0.5 h-4 w-px bg-slate-200" />
    </template>

    <button type="button" class="rounded-md bg-blue-700 px-2 py-1 font-semibold text-white disabled:opacity-50" :disabled="saving" @click="emit('save')">
      {{ saving ? (isVi ? 'Đang lưu…' : 'Saving…') : (isVi ? 'Lưu' : 'Save') }}
    </button>
    <button type="button" class="rounded-md px-2 py-1 hover:bg-slate-100" :disabled="saving" @click="emit('cancel')">
      {{ isVi ? 'Hủy' : 'Cancel' }}
    </button>

    <!-- Inline Link Popover -->
    <div v-if="linkPopoverOpen" class="mt-1 flex w-full flex-col gap-1 border-t border-slate-100 px-1 pt-1" @click.stop>
      <div class="flex flex-wrap items-center gap-1.5">
        <input
          ref="linkInputRef"
          v-model="linkUrl"
          type="url"
          class="min-w-36 flex-1 rounded border border-slate-300 px-1.5 py-0.5 text-xs focus:border-blue-500 focus:outline-none"
          :placeholder="isVi ? 'https://... hoặc mailto:...' : 'https://... or mailto:...'"
          @keydown.enter.prevent="applyInlineLink"
          @keydown.esc.stop.prevent="linkPopoverOpen = false"
        />
        <button type="button" class="rounded bg-blue-700 px-2 py-0.5 text-[11px] font-semibold text-white" @click="applyInlineLink">
          {{ isVi ? 'Chèn' : 'Insert' }}
        </button>
        <button type="button" class="rounded px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100" @click="linkPopoverOpen = false">
          {{ isVi ? 'Hủy' : 'Cancel' }}
        </button>
      </div>
      <p v-if="linkError" class="text-[11px] font-medium text-rose-600">{{ linkError }}</p>
    </div>

    <!-- Inline Tag Popover -->
    <div v-if="inlineTagOpen" class="mt-1 flex w-full flex-wrap items-center gap-1.5 border-t border-slate-100 px-1 pt-1" @click.stop>
      <input
        ref="tagInputRef"
        v-model="inlineTagText"
        type="text"
        class="w-28 rounded border border-slate-300 px-1.5 py-0.5 text-xs focus:border-blue-500 focus:outline-none"
        :placeholder="isVi ? 'Nhãn thẻ...' : 'Tag label...'"
        @keydown.enter.prevent="applyInlineTag"
        @keydown.esc.stop.prevent="inlineTagOpen = false"
      />
      <button
        v-for="color in inlineTagColors"
        :key="color.id"
        type="button"
        class="h-4 w-4 rounded-full border"
        :class="inlineTagColor === color.id ? 'border-slate-900 scale-110' : 'border-transparent'"
        :style="{ backgroundColor: color.dot }"
        @mousedown.prevent="inlineTagColor = color.id"
      />
      <button type="button" class="rounded bg-blue-700 px-2 py-0.5 text-[11px] font-semibold text-white" @click="applyInlineTag">
        {{ isVi ? 'Chèn' : 'Insert' }}
      </button>
      <button type="button" class="rounded px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100" @click="inlineTagOpen = false">
        {{ isVi ? 'Hủy' : 'Cancel' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.node-tool {
  border-radius: 0.375rem;
  padding: 0.25rem;
}
.node-tool:hover { background-color: #f1f5f9; }
.node-tool:disabled { opacity: 0.35; }
.node-tool svg { pointer-events: none; }
</style>
