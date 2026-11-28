<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import {
  Check, Copy, ExternalLink, Eye, FileText, FolderOpen, HardDrive, Image as ImageIcon, Loader2, Lock, Trash2, Upload, X,
} from '@lucide/vue'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { fileApi } from '@/services/api'
import type { UploadedFileItem } from '@/types/saas'
import { formatApiError } from '@/utils/apiErrors'
import { optimizeImageFile } from '@/utils/imageOptimize'

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

const props = withDefaults(
  defineProps<{
    open: boolean
    accept?: 'image' | 'pdf' | 'all'
    mode?: 'pick' | 'manage'
  }>(),
  {
    accept: 'all',
    mode: 'pick',
  },
)

const emit = defineEmits<{
  close: []
  select: [url: string]
}>()

const { isVi } = useI18n()
const { isLocked } = useFeatureFlags()
const mediaUploadLocked = computed(() => isLocked('mediaUploadEnabled'))
const files = ref<UploadedFileItem[]>([])
const usedStorageBytes = ref(0)
const maxStorageBytes = ref(20 * 1024 * 1024)
const loading = ref(false)
const uploading = ref(false)
const deletingId = ref<string | null>(null)
const confirmDeleteId = ref<string | null>(null)
const copiedFileId = ref<string | null>(null)
const previewFile = ref<UploadedFileItem | null>(null)
const errorText = ref('')
const uploadInputRef = ref<HTMLInputElement | null>(null)

useModalEffects(toRef(props, 'open'), () => {
  if (previewFile.value) {
    previewFile.value = null
    return
  }
  if (!uploading.value && !deletingId.value) {
    emit('close')
  }
})

const filteredFiles = computed(() => {
  if (props.accept === 'image') {
    return files.value.filter((f) => f.contentType.startsWith('image/'))
  }
  if (props.accept === 'pdf') {
    return files.value.filter((f) => f.contentType === 'application/pdf')
  }
  return files.value
})

const inputAcceptAttr = computed(() => {
  if (props.accept === 'image') return 'image/png,image/jpeg,image/webp,image/gif'
  if (props.accept === 'pdf') return 'application/pdf'
  return 'image/png,image/jpeg,image/webp,image/gif,application/pdf'
})

const isUnlimitedQuota = computed(() => maxStorageBytes.value < 0)

const quotaPercent = computed(() => {
  if (isUnlimitedQuota.value || maxStorageBytes.value <= 0) return 0
  return Math.min(100, Math.round((usedStorageBytes.value / maxStorageBytes.value) * 100))
})

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(2)
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatDate(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return ''
  return new Date(parsed).toLocaleDateString(isVi.value ? 'vi-VN' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

async function loadFiles() {
  loading.value = true
  errorText.value = ''
  confirmDeleteId.value = null
  try {
    const res = await fileApi.listMyFiles()
    files.value = res.files
    usedStorageBytes.value = res.usedStorageBytes
    maxStorageBytes.value = res.maxStorageBytes
  } catch (err) {
    errorText.value = err instanceof Error
      ? err.message
      : isVi.value ? 'Không thể tải kho tệp.' : 'Failed to load media library.'
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      void loadFiles()
    } else {
      confirmDeleteId.value = null
      previewFile.value = null
      errorText.value = ''
    }
  },
  { immediate: true },
)

function triggerUpload() {
  if (mediaUploadLocked.value || uploading.value || loading.value) return
  uploadInputRef.value?.click()
}

async function handleUploadChange(event: Event) {
  if (mediaUploadLocked.value) return
  const input = event.target as HTMLInputElement
  const rawFile = input.files?.[0]
  input.value = ''
  if (!rawFile) return

  errorText.value = ''
  const lower = rawFile.name.toLowerCase()
  const isPdf = rawFile.type === 'application/pdf' || lower.endsWith('.pdf')
  const isAllowedImage = !lower.endsWith('.svg') && rawFile.type !== 'image/svg+xml' && ALLOWED_IMAGE_TYPES.has(rawFile.type)

  if (props.accept === 'image' && !isAllowedImage) {
    errorText.value = isVi.value
      ? 'Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF (không hỗ trợ SVG).'
      : 'Only PNG, JPG, WEBP, or GIF images are allowed.'
    return
  }
  if (props.accept === 'pdf' && !isPdf) {
    errorText.value = isVi.value ? 'Vui lòng chọn tệp PDF.' : 'Please select a PDF file.'
    return
  }
  if (props.accept === 'all' && !isAllowedImage && !isPdf) {
    errorText.value = isVi.value
      ? 'Chỉ hỗ trợ ảnh (PNG, JPG, WEBP, GIF) hoặc PDF.'
      : 'Only images (PNG, JPG, WEBP, GIF) or PDF files are allowed.'
    return
  }

  uploading.value = true
  try {
    const preparedFile = isAllowedImage ? await optimizeImageFile(rawFile) : rawFile
    await fileApi.uploadFile(preparedFile)
    await loadFiles()
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Tải tệp lên thất bại.', 'Upload failed.')
  } finally {
    uploading.value = false
  }
}

function selectFile(file: UploadedFileItem) {
  if (props.mode === 'manage') {
    openPreview(file)
    return
  }
  emit('select', file.url)
  emit('close')
}

function openPreview(file: UploadedFileItem) {
  if (file.contentType.startsWith('image/')) {
    previewFile.value = file
  } else if (typeof window !== 'undefined') {
    window.open(file.url, '_blank', 'noopener,noreferrer')
  }
}

async function copyFileUrl(file: UploadedFileItem) {
  const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${file.url}` : file.url
  try {
    await navigator.clipboard.writeText(fullUrl)
    copiedFileId.value = file.id
    setTimeout(() => {
      if (copiedFileId.value === file.id) copiedFileId.value = null
    }, 1600)
  } catch {
    errorText.value = isVi.value ? 'Không thể sao chép đường dẫn.' : 'Could not copy URL.'
  }
}

async function deleteFile(file: UploadedFileItem) {
  if (deletingId.value) return
  deletingId.value = file.id
  errorText.value = ''
  try {
    await fileApi.deleteFile(file.id)
    files.value = files.value.filter((f) => f.id !== file.id)
    usedStorageBytes.value = Math.max(0, usedStorageBytes.value - file.sizeBytes)
    confirmDeleteId.value = null
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể xóa tệp.', 'Failed to delete file.')
  } finally {
    deletingId.value = null
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="no-print fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      :aria-label="isVi ? 'Kho tệp đa phương tiện' : 'Media Library'"
      data-editor-control
      @click.self="!uploading && !deletingId && emit('close')"
    >
      <div class="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <FolderOpen class="size-4" />
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-950">
                {{
                  accept === 'image'
                    ? (isVi ? 'Kho ảnh của bạn' : 'Your Image Library')
                    : accept === 'pdf'
                      ? (isVi ? 'Kho PDF của bạn' : 'Your PDF Library')
                      : (isVi ? 'Kho tệp của bạn' : 'Your Media Library')
                }}
              </h2>
              <p class="text-[11px] text-slate-500">
                {{
                  isVi
                    ? 'Chọn tệp đã tải lên hoặc dọn dẹp tệp cũ để giải phóng dung lượng.'
                    : 'Pick an uploaded file or delete unused files to free up quota.'
                }}
              </p>
            </div>
          </div>
          <button
            type="button"
            class="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            :disabled="uploading || !!deletingId"
            :aria-label="isVi ? 'Đóng' : 'Close'"
            @click="emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>

        <!-- Storage Quota + Upload Bar -->
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-6 py-3">
          <div class="min-w-48 flex-1">
            <div class="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span class="inline-flex items-center gap-1">
                <HardDrive class="size-3.5 text-slate-500" />
                <span>{{ isVi ? 'Dung lượng đã dùng' : 'Storage used' }}</span>
              </span>
              <span class="font-mono" :class="!isUnlimitedQuota && quotaPercent >= 85 ? 'text-amber-700' : 'text-slate-700'">
                <template v-if="isUnlimitedQuota">
                  {{ formatMb(usedStorageBytes) }} / ∞ MB
                </template>
                <template v-else>
                  {{ formatMb(usedStorageBytes) }} / {{ formatMb(maxStorageBytes) }} MB ({{ quotaPercent }}%)
                </template>
              </span>
            </div>
            <div v-if="!isUnlimitedQuota" class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                class="h-full rounded-full transition-all"
                :class="quotaPercent >= 90 ? 'bg-rose-600' : quotaPercent >= 75 ? 'bg-amber-500' : 'bg-blue-600'"
                :style="{ width: `${quotaPercent}%` }"
              />
            </div>
          </div>

          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            :class="mediaUploadLocked ? 'border border-amber-200 bg-amber-50 text-amber-800' : 'bg-blue-700 text-white hover:bg-blue-800'"
            :disabled="mediaUploadLocked || uploading || loading"
            :title="mediaUploadLocked ? (isVi ? 'Tính năng tải lên đang tạm khóa' : 'Upload is temporarily disabled') : undefined"
            @click="triggerUpload"
          >
            <Lock v-if="mediaUploadLocked" class="size-3.5" />
            <Loader2 v-else-if="uploading" class="size-3.5 animate-spin" />
            <Upload v-else class="size-3.5" />
            <span>
              {{
                mediaUploadLocked
                  ? (isVi ? 'Tải lên tạm khóa · Coming soon' : 'Upload locked · Coming soon')
                  : uploading
                    ? (isVi ? 'Đang tối ưu & tải…' : 'Optimizing & uploading…')
                    : (isVi ? 'Tải tệp mới' : 'Upload new')
              }}
            </span>
          </button>
          <input
            ref="uploadInputRef"
            type="file"
            :accept="inputAcceptAttr"
            class="sr-only"
            @change="handleUploadChange"
          />
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto p-6">
          <p v-if="errorText" role="alert" class="mb-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {{ errorText }}
          </p>

          <div v-if="loading" class="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
            <Loader2 class="size-4 animate-spin" />
            <span>{{ isVi ? 'Đang tải danh sách tệp…' : 'Loading files…' }}</span>
          </div>

          <div
            v-else-if="!filteredFiles.length"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-14 text-center"
          >
            <div class="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-xs">
              <FileText v-if="accept === 'pdf'" class="size-5" />
              <ImageIcon v-else class="size-5" />
            </div>
            <p class="text-sm font-semibold text-slate-700">
              {{
                accept === 'image'
                  ? (isVi ? 'Chưa có ảnh nào trong kho' : 'No images uploaded yet')
                  : accept === 'pdf'
                    ? (isVi ? 'Chưa có file PDF nào trong kho' : 'No PDFs uploaded yet')
                    : (isVi ? 'Kho tệp đang trống' : 'Your media library is empty')
              }}
            </p>
            <p class="mt-1 text-xs text-slate-500">
              {{ isVi ? 'Nhấn "Tải tệp mới" ở góc trên để thêm tệp.' : 'Click "Upload new" above to add your first file.' }}
            </p>
          </div>

          <div v-else class="grid gap-3 sm:grid-cols-2">
            <div
              v-for="file in filteredFiles"
              :key="file.id"
              class="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-blue-300"
            >
              <button
                type="button"
                class="flex items-center gap-3 p-3 text-left transition-colors hover:bg-slate-50/70"
                @click="selectFile(file)"
              >
                <div class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
                  <img
                    v-if="file.contentType.startsWith('image/')"
                    :src="file.url"
                    :alt="file.filename"
                    class="h-full w-full object-cover"
                    loading="lazy"
                  />
                  <FileText v-else class="size-6 text-rose-600" />
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <p class="truncate text-xs font-semibold text-slate-900" :title="file.filename">
                      {{ file.filename }}
                    </p>
                    <span
                      v-if="(file.usageCount ?? 0) > 0"
                      class="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-800"
                      :title="isVi ? `Đang dùng ở ${file.usageCount} vị trí` : `Used in ${file.usageCount} place(s)`"
                    >
                      {{ isVi ? `Đang dùng (${file.usageCount})` : `In use (${file.usageCount})` }}
                    </span>
                  </div>
                  <p class="mt-0.5 font-mono text-[10px] text-slate-500">
                    {{ formatSize(file.sizeBytes) }}
                    <template v-if="formatDate(file.createdAt)">
                      · {{ formatDate(file.createdAt) }}
                    </template>
                  </p>
                </div>
              </button>

              <div class="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 bg-slate-50/60 px-3 py-2">
                <div class="flex items-center gap-1">
                  <button
                    v-if="mode === 'pick'"
                    type="button"
                    class="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                    @click="selectFile(file)"
                  >
                    <Check class="size-3" />
                    <span>{{ isVi ? 'Chọn' : 'Select' }}</span>
                  </button>

                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    :title="isVi ? 'Xem trước' : 'Preview'"
                    @click="openPreview(file)"
                  >
                    <Eye v-if="file.contentType.startsWith('image/')" class="size-3" />
                    <ExternalLink v-else class="size-3" />
                    <span>{{ isVi ? 'Xem' : 'View' }}</span>
                  </button>

                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    :title="isVi ? 'Sao chép đường dẫn' : 'Copy URL'"
                    @click="copyFileUrl(file)"
                  >
                    <Check v-if="copiedFileId === file.id" class="size-3 text-blue-600" />
                    <Copy v-else class="size-3" />
                    <span>{{ copiedFileId === file.id ? (isVi ? 'Đã chép' : 'Copied') : 'URL' }}</span>
                  </button>
                </div>

                <div v-if="confirmDeleteId === file.id" class="flex flex-col items-end gap-1">
                  <span v-if="(file.usageCount ?? 0) > 0" class="text-[10px] font-semibold text-amber-700">
                    {{ isVi ? 'Tệp đang được dùng! Xóa sẽ làm gãy ảnh/PDF.' : 'File is in use! Deleting will break links.' }}
                  </span>
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      class="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      :disabled="deletingId === file.id"
                      @click="deleteFile(file)"
                    >
                      {{ deletingId === file.id ? (isVi ? 'Đang xóa…' : 'Deleting…') : (isVi ? 'Xác nhận xóa' : 'Confirm') }}
                    </button>
                    <button
                      type="button"
                      class="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70"
                      :disabled="deletingId === file.id"
                      @click="confirmDeleteId = null"
                    >
                      {{ isVi ? 'Hủy' : 'Cancel' }}
                    </button>
                  </div>
                </div>
                <button
                  v-else
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                  :title="isVi ? 'Xóa tệp này' : 'Delete file'"
                  @click="confirmDeleteId = file.id"
                >
                  <Trash2 class="size-3" />
                  <span>{{ isVi ? 'Xóa' : 'Delete' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Image Lightbox Preview -->
      <div
        v-if="previewFile"
        class="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-6"
        @click.self="previewFile = null"
      >
        <div class="relative flex max-h-[85vh] max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
          <div class="flex items-center justify-between gap-4 border-b border-slate-800 px-4 py-2.5 text-xs text-slate-200">
            <span class="truncate font-mono">{{ previewFile.filename }}</span>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              @click="previewFile = null"
            >
              <X class="size-4" />
            </button>
          </div>
          <div class="flex items-center justify-center overflow-auto bg-slate-950 p-4">
            <img :src="previewFile.url" :alt="previewFile.filename" class="max-h-[70vh] max-w-full rounded object-contain" />
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
