<script setup lang="ts">
import { ref, watch } from 'vue'
import { FolderOpen, Image as ImageIcon, Loader2, Upload, X } from '@lucide/vue'
import MediaLibraryModal from '@/components/pages/MediaLibraryModal.vue'
import { useI18n } from '@/composables/useI18n'
import { portfolioApi } from '@/services/api'
import { optimizeImageFile } from '@/utils/imageOptimize'

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

const props = withDefaults(
  defineProps<{
    modelValue?: string
    label?: string
    disabled?: boolean
  }>(),
  {
    modelValue: undefined,
    label: undefined,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | undefined]
}>()

const { isVi } = useI18n()
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const libraryOpen = ref(false)
const errorText = ref('')
const previewFailed = ref(false)

watch(
  () => props.modelValue,
  () => {
    previewFailed.value = false
  },
)

function isValidImageUrl(val: string): boolean {
  return /^(https?:\/\/|\/api\/files\/)/i.test(val)
}

function onUrlInput(event: Event) {
  const val = (event.target as HTMLInputElement).value.trim()
  if (!val) {
    errorText.value = ''
    emit('update:modelValue', undefined)
    return
  }
  if (!isValidImageUrl(val)) {
    errorText.value = isVi.value
      ? 'URL ảnh phải bắt đầu bằng https://, http:// hoặc /api/files/.'
      : 'Image URL must start with https://, http://, or /api/files/.'
    return
  }
  errorText.value = ''
  emit('update:modelValue', val)
}

function clearImage() {
  errorText.value = ''
  emit('update:modelValue', undefined)
}

function triggerUpload() {
  if (props.disabled || uploading.value) return
  fileInput.value?.click()
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  errorText.value = ''
  const lowerName = file.name.toLowerCase()
  if (lowerName.endsWith('.svg') || file.type === 'image/svg+xml' || !ALLOWED_TYPES.has(file.type)) {
    errorText.value = isVi.value
      ? 'Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF (không hỗ trợ SVG).'
      : 'Only PNG, JPG, WEBP, or GIF images are allowed (SVG is rejected).'
    return
  }

  uploading.value = true
  try {
    const optimized = await optimizeImageFile(file)
    const res = await portfolioApi.uploadFile(optimized)
    emit('update:modelValue', res.url)
  } catch (err) {
    errorText.value = err instanceof Error
      ? err.message
      : isVi.value ? 'Tải ảnh lên thất bại.' : 'Image upload failed.'
  } finally {
    uploading.value = false
  }
}

function handleLibrarySelect(url: string) {
  errorText.value = ''
  emit('update:modelValue', url)
  libraryOpen.value = false
}
</script>

<template>
  <div class="grid gap-1.5">
    <span v-if="label" class="text-[11px] font-medium text-slate-600">{{ label }}</span>

    <div class="flex items-center gap-1">
      <input
        type="text"
        :value="modelValue ?? ''"
        :disabled="disabled || uploading"
        placeholder="https://… hoặc /api/files/…"
        class="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-50"
        @input="onUrlInput"
      />
      <button
        type="button"
        :disabled="disabled || uploading"
        class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
        :title="isVi ? 'Tải ảnh từ máy' : 'Upload image'"
        @click="triggerUpload"
      >
        <Loader2 v-if="uploading" class="size-3.5 animate-spin text-blue-600" />
        <Upload v-else class="size-3.5" />
        <span>{{ uploading ? (isVi ? 'Đang tải…' : 'Uploading…') : (isVi ? 'Tải lên' : 'Upload') }}</span>
      </button>
      <button
        type="button"
        :disabled="disabled || uploading"
        class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
        :title="isVi ? 'Chọn từ kho ảnh' : 'Open media library'"
        @click="libraryOpen = true"
      >
        <FolderOpen class="size-3.5 text-blue-700" />
        <span>{{ isVi ? 'Kho ảnh' : 'Library' }}</span>
      </button>
      <button
        v-if="modelValue"
        type="button"
        :disabled="disabled || uploading"
        class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
        :aria-label="isVi ? 'Xóa ảnh' : 'Clear image'"
        :title="isVi ? 'Xóa ảnh' : 'Clear image'"
        @click="clearImage"
      >
        <X class="size-3.5" />
      </button>
    </div>

    <input
      ref="fileInput"
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif"
      class="sr-only"
      @change="handleFileChange"
    />

    <p v-if="errorText" role="alert" class="rounded bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700">
      {{ errorText }}
    </p>

    <div v-if="modelValue" class="flex items-center gap-2 rounded-md border border-slate-200 bg-white p-1.5">
      <img
        v-if="!previewFailed"
        :src="modelValue"
        alt="Preview"
        class="h-10 w-10 shrink-0 rounded border border-slate-100 object-cover"
        @error="previewFailed = true"
      />
      <div
        v-else
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-slate-100 bg-slate-50 text-slate-400"
      >
        <ImageIcon class="size-4" />
      </div>
      <span class="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-500">{{ modelValue }}</span>
    </div>

    <MediaLibraryModal
      :open="libraryOpen"
      accept="image"
      @close="libraryOpen = false"
      @select="handleLibrarySelect"
    />
  </div>
</template>
