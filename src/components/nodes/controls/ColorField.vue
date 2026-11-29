<script setup lang="ts">
import { ref, watch } from 'vue'
import { X } from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    label?: string
    allowTransparent?: boolean
    disabled?: boolean
  }>(),
  {
    modelValue: undefined,
    label: undefined,
    allowTransparent: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | undefined]
}>()

const { isVi } = useI18n()
const textValue = ref(props.modelValue ?? '')

watch(
  () => props.modelValue,
  (val) => {
    textValue.value = val ?? ''
  },
)

function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const withHash = /^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(trimmed) ? `#${trimmed}` : trimmed
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(withHash)) {
    return withHash.toLowerCase()
  }
  return null
}

function toPickerValue(val?: string): string {
  if (!val || val === 'transparent') return '#18181b'
  const hex = normalizeHex(val)
  if (!hex) return '#18181b'
  if (hex.length === 4) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
  }
  return hex
}

function onPickerInput(event: Event) {
  const value = (event.target as HTMLInputElement).value
  emit('update:modelValue', value.toLowerCase())
}

function onTextInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  textValue.value = raw
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed) {
    emit('update:modelValue', undefined)
    return
  }
  if (props.allowTransparent && trimmed === 'transparent') {
    emit('update:modelValue', 'transparent')
    return
  }
  const hex = normalizeHex(trimmed)
  if (hex) {
    emit('update:modelValue', hex)
  }
}

function onTextBlur() {
  textValue.value = props.modelValue ?? ''
}

function clearValue() {
  textValue.value = ''
  emit('update:modelValue', undefined)
}

function toggleTransparent() {
  if (props.modelValue === 'transparent') {
    clearValue()
  } else {
    emit('update:modelValue', 'transparent')
  }
}
</script>

<template>
  <div class="grid gap-1">
    <span v-if="label" class="text-[11px] font-medium text-slate-600">{{ label }}</span>
    <div class="flex items-center gap-1">
      <label
        class="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded-md border border-slate-200 bg-white"
        :class="{ 'cursor-not-allowed opacity-50': disabled }"
        :title="modelValue || (isVi ? 'Chọn màu' : 'Pick color')"
      >
        <span
          class="block h-full w-full"
          :style="
            modelValue === 'transparent'
              ? { background: 'repeating-conic-gradient(#e2e8f0 0% 25%, #fff 0% 50%) 50% / 8px 8px' }
              : modelValue
                ? { backgroundColor: modelValue }
                : { background: 'linear-gradient(to top right, #f8fafc calc(50% - 1px), #cbd5e1 50%, #f8fafc calc(50% + 1px))' }
          "
        />
        <input
          type="color"
          class="sr-only"
          :disabled="disabled"
          :value="toPickerValue(modelValue)"
          @input="onPickerInput"
        />
      </label>

      <input
        type="text"
        :value="textValue"
        :disabled="disabled"
        :placeholder="isVi ? 'Mặc định' : 'Default'"
        class="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:opacity-50"
        @input="onTextInput"
        @blur="onTextBlur"
      />

      <button
        v-if="allowTransparent"
        type="button"
        :disabled="disabled"
        class="h-7 shrink-0 rounded-md border px-1.5 text-[10px] font-medium transition-colors disabled:opacity-50"
        :class="
          modelValue === 'transparent'
            ? 'border-blue-600 bg-blue-50 text-blue-800'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
        "
        :title="isVi ? 'Nền trong suốt' : 'Transparent background'"
        @click="toggleTransparent"
      >
        {{ isVi ? 'Trong' : 'None' }}
      </button>

      <button
        v-if="modelValue"
        type="button"
        :disabled="disabled"
        class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
        :aria-label="isVi ? 'Xóa màu' : 'Clear color'"
        :title="isVi ? 'Xóa màu' : 'Clear color'"
        @click="clearValue"
      >
        <X class="size-3.5" />
      </button>
    </div>
  </div>
</template>
