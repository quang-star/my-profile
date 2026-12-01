<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { getNodeIcon, nodeIconId } from '@/components/nodes/nodeIcons'
import type { InlineIconAttrs } from '@/editor/extensions/InlineIcon'
import { fetchRemoteIconSvg, parseRemoteIconName } from '@/utils/iconLoader'

const props = defineProps(nodeViewProps)

const editable = computed(() => props.editor.isEditable)
const attrs = computed(() => props.node.attrs as InlineIconAttrs)
const iconName = computed(() => (attrs.value.name || 'star').trim())

const localDef = computed(() => {
  if (iconName.value.includes(':')) return undefined
  return getNodeIcon(iconName.value)
})
const localSocialId = computed(() => (localDef.value ? nodeIconId(iconName.value) : undefined))

const remoteSvg = ref<string | null>(null)
const loadingRemote = ref(false)
let fetchSeq = 0

watch(
  iconName,
  async (name) => {
    const seq = ++fetchSeq
    if (!name || !name.includes(':') || !parseRemoteIconName(name)) {
      remoteSvg.value = null
      loadingRemote.value = false
      return
    }
    loadingRemote.value = true
    const svg = await fetchRemoteIconSvg(name)
    if (seq !== fetchSeq) return
    remoteSvg.value = svg
    loadingRemote.value = false
  },
  { immediate: true },
)

const wrapperStyle = computed(() => {
  const size = attrs.value.size?.trim() || '1em'
  const style: Record<string, string> = {
    height: size,
  }
  if (!localDef.value && !remoteSvg.value) {
    style.width = size
  }
  if (attrs.value.color?.trim()) {
    style.color = attrs.value.color.trim()
  }
  return style
})
</script>

<template>
  <NodeViewWrapper
    as="span"
    class="cv-inline-icon-wrap"
    :class="{ 'cv-inline-icon-selected': editable && selected }"
    :style="wrapperStyle"
    :title="editable ? iconName : undefined"
    contenteditable="false"
  >
    <component
      :is="localDef.component"
      v-if="localDef"
      :id="localSocialId"
      class="cv-inline-icon-svg-el"
      aria-hidden="true"
    />
    <span
      v-else-if="remoteSvg"
      class="cv-inline-icon-svg"
      aria-hidden="true"
      v-html="remoteSvg"
    />
    <span
      v-else
      class="cv-inline-icon-fallback"
      :class="{ 'animate-pulse': loadingRemote }"
      aria-hidden="true"
    />
  </NodeViewWrapper>
</template>
