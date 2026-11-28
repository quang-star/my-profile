<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Plus } from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'
import { useNodes } from '@/composables/useNodes'
import { SECTION_PRESETS } from '@/data/sectionPresets'
import { getNodeIcon, nodeIconId, nodeIcons } from './nodeIcons'
import type { NodeAttrs, NodeTag } from '@/types/node'

const props = defineProps<{
  parentId: string | null
  parentTag?: string
  beforeId?: string
  label: string
}>()

const { isVi } = useI18n()
const { insertCanvasNode, insertSectionPreset, visualSaving, flushInspectorSave, flushActiveTextSave } = useNodes()
const triggerRef = ref<HTMLButtonElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const menu = ref<'blocks' | 'icons' | null>(null)
const tab = ref<'presets' | 'basic'>('presets')
const menuPos = ref({ top: 0, left: 0 })
const isRoot = computed(() => props.parentId === null)
const choices = [
  { tag: 'section', vi: 'Mục', en: 'Section' },
  { tag: 'grid', vi: 'Lưới', en: 'Grid' },
  { tag: 'heading', vi: 'Tiêu đề', en: 'Heading' },
  { tag: 'text', vi: 'Chữ', en: 'Text' },
  { tag: 'icon', vi: 'Icon', en: 'Icon' },
  { tag: 'card', vi: 'Card', en: 'Card' },
  { tag: 'badge', vi: 'Nhãn', en: 'Badge' },
  { tag: 'image', vi: 'Ảnh', en: 'Image' },
  { tag: 'link-button', vi: 'Nút liên kết', en: 'Link button' },
  { tag: 'list', vi: 'Danh sách', en: 'List' },
  { tag: 'divider', vi: 'Đường phân cách', en: 'Divider' },
] as const
const available = computed(() => choices.filter(({ tag }) => {
  if (props.parentTag === 'badge-group') return tag === 'badge'
  return tag !== 'section' || props.parentId === null
}))

function updateMenuPosition() {
  const trigger = triggerRef.value
  const popover = menuRef.value
  if (!trigger || !popover || typeof window === 'undefined') return
  const bounds = trigger.getBoundingClientRect()
  const popRect = popover.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const margin = 12

  let left = bounds.right - popRect.width
  if (left < margin) left = Math.min(bounds.left, vw - popRect.width - margin)
  left = Math.max(margin, Math.min(left, vw - popRect.width - margin))

  const openBelow = bounds.top < popRect.height + 16 || bounds.bottom + popRect.height + 12 <= vh
  let top = openBelow ? bounds.bottom + 6 : bounds.top - popRect.height - 6
  top = Math.max(margin, Math.min(top, vh - popRect.height - margin))

  menuPos.value = { top: Math.round(top), left: Math.round(left) }
}

function closeMenu() {
  menu.value = null
}

function handleDocPointerDown(event: PointerEvent) {
  if (!menu.value) return
  const target = event.target as Node | null
  if (target && (triggerRef.value?.contains(target) || menuRef.value?.contains(target))) return
  closeMenu()
}

function handleDocKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && menu.value) {
    event.preventDefault()
    event.stopPropagation()
    closeMenu()
  }
}

watch(menu, (val) => {
  if (val) {
    void nextTick(updateMenuPosition)
    document.addEventListener('pointerdown', handleDocPointerDown, true)
    window.addEventListener('keydown', handleDocKeydown, true)
    window.addEventListener('resize', updateMenuPosition, { passive: true })
  } else {
    document.removeEventListener('pointerdown', handleDocPointerDown, true)
    window.removeEventListener('keydown', handleDocKeydown, true)
    window.removeEventListener('resize', updateMenuPosition)
  }
})

watch(tab, () => {
  if (menu.value) void nextTick(updateMenuPosition)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocPointerDown, true)
  window.removeEventListener('keydown', handleDocKeydown, true)
  window.removeEventListener('resize', updateMenuPosition)
})

function toggle() {
  if (menu.value) {
    menu.value = null
    return
  }
  tab.value = 'presets'
  menu.value = 'blocks'
}

async function insertPreset(presetId: string) {
  menu.value = null
  await insertSectionPreset(presetId, props.beforeId)
}

async function insert(tag: NodeTag, icon?: string) {
  if (tag === 'icon' && !icon) {
    menu.value = 'icons'
    void nextTick(updateMenuPosition)
    return
  }
  menu.value = null
  if (!(await flushActiveTextSave()) || !(await flushInspectorSave())) return
  const attrs: NodeAttrs = {}
  if (tag === 'card') Object.assign(attrs, { bgColor: '#ffffff', borderColor: '#e2e8f0', rounded: '3xl', padding: 'md' })
  if (tag === 'grid') Object.assign(attrs, { cols: 2, gap: 4 })
  if (tag === 'heading') attrs.level = 'h2'
  if (tag === 'badge') Object.assign(attrs, { bgColor: '#eff6ff', textColor: '#1d4ed8', borderColor: '#bfdbfe' })
  if (icon) Object.assign(attrs, { icon, iconSize: 24, iconColor: '#1d4ed8' })
  await insertCanvasNode({
    tag, attrs, parentId: props.parentId, beforeId: props.beforeId, contentVi: '', contentEn: '',
  }, ['heading', 'text', 'list', 'badge', 'link-button'].includes(tag))
}
</script>

<template>
  <div class="relative inline-block" data-editor-control @click.stop>
    <button
      ref="triggerRef"
      type="button"
      class="flex items-center gap-1 whitespace-nowrap rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-800 shadow-sm hover:bg-blue-50 disabled:opacity-50"
      :disabled="visualSaving"
      :aria-expanded="!!menu"
      @click="toggle"
    >
      <Plus class="size-3.5" />
      {{ label }}
    </button>

    <Teleport to="body">
      <div
        v-if="menu"
        ref="menuRef"
        data-editor-control
        class="fixed z-[55] overflow-auto rounded-xl border border-slate-200 bg-white p-1.5 text-sm text-slate-800 shadow-xl"
        :class="isRoot && menu === 'blocks' ? 'max-h-[min(26rem,70vh)] w-[min(22rem,calc(100vw-2rem))]' : 'max-h-60 min-w-40'"
        :style="{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }"
        @click.stop
      >
        <div v-if="isRoot && menu === 'blocks'" class="mb-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 text-xs font-semibold" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'presets'"
            class="rounded-md px-2 py-1.5"
            :class="tab === 'presets' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'"
            @click="tab = 'presets'"
          >
            {{ isVi ? 'Mẫu dựng sẵn' : 'Section templates' }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'basic'"
            class="rounded-md px-2 py-1.5"
            :class="tab === 'basic' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'"
            @click="tab = 'basic'"
          >
            {{ isVi ? 'Khối cơ bản' : 'Basic blocks' }}
          </button>
        </div>

        <template v-if="menu === 'blocks' && isRoot && tab === 'presets'">
          <button
            v-for="preset in SECTION_PRESETS"
            :key="preset.id"
            type="button"
            class="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-blue-50"
            @click="insertPreset(preset.id)"
          >
            <span class="grid size-9 shrink-0 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
              <component
                :is="getNodeIcon(preset.icon)?.component"
                :id="nodeIconId(preset.icon)"
                class="size-4"
                aria-hidden="true"
              />
            </span>
            <span class="min-w-0">
              <span class="block text-[13px] font-semibold text-slate-900">{{ isVi ? preset.titleVi : preset.titleEn }}</span>
              <span class="block truncate text-xs text-slate-500">{{ isVi ? preset.descVi : preset.descEn }}</span>
            </span>
          </button>
        </template>
        <template v-else-if="menu === 'blocks'">
          <button v-for="item in available" :key="item.tag" type="button" class="block w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium hover:bg-blue-50" @click="insert(item.tag)">
            {{ isVi ? item.vi : item.en }}
          </button>
        </template>
        <template v-else>
          <button type="button" class="mb-1 w-full rounded-lg p-1 text-left text-xs hover:bg-slate-100" @click="menu = 'blocks'; tab = 'basic'">
            {{ isVi ? '← Chọn loại khối' : '← Block type' }}
          </button>
          <div class="grid w-40 grid-cols-4 gap-1">
            <button v-for="(icon, key) in nodeIcons" :key="key" type="button" class="grid size-9 place-items-center rounded-lg hover:bg-blue-50" :title="icon.label" :aria-label="icon.label" @click="insert('icon', key)">
              <component :is="icon.component" :id="nodeIconId(key)" class="size-4" aria-hidden="true" />
            </button>
          </div>
        </template>
      </div>
    </Teleport>
  </div>
</template>
