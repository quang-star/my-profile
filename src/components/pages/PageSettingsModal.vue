<script setup lang="ts">
import { reactive, ref, toRef, watch } from 'vue'
import { FolderOpen, Loader2, Settings2, Upload, X } from '@lucide/vue'
import ColorField from '@/components/nodes/controls/ColorField.vue'
import ImageField from '@/components/nodes/controls/ImageField.vue'
import MediaLibraryModal from '@/components/pages/MediaLibraryModal.vue'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { fileApi } from '@/services/api'
import { pageApi } from '@/services/pageApi'
import { parsePageTheme, serializePageTheme, type PageLanguageMode, type PageSummary, type PageVisibility } from '@/types/saas'
import { formatApiError } from '@/utils/apiErrors'

const props = defineProps<{
  open: boolean
  page: PageSummary | null
}>()

const emit = defineEmits<{
  close: []
  updated: [page: PageSummary]
}>()

const { isVi } = useI18n()
useModalEffects(toRef(props, 'open'), () => emit('close'))

const form = reactive({
  title: '',
  slug: '',
  description: '',
  visibility: 'DRAFT' as PageVisibility,
  isPrimary: false,
  cvPdfUrl: '',
  bgColor: undefined as string | undefined,
  hideNavbar: false,
  languageMode: 'bilingual' as PageLanguageMode,
  ogImageUrl: undefined as string | undefined,
})

const pdfInputRef = ref<HTMLInputElement | null>(null)
const pdfLibraryOpen = ref(false)
const uploadingPdf = ref(false)
const saving = ref(false)
const errorText = ref('')

watch(
  () => [props.open, props.page] as const,
  ([open, page]) => {
    if (!open || !page) return
    errorText.value = ''
    form.title = page.title
    form.slug = page.slug
    form.description = page.description || ''
    form.visibility = (page.visibility as PageVisibility) || 'DRAFT'
    form.isPrimary = page.isPrimary
    form.cvPdfUrl = page.cvPdfUrl || ''
    const theme = parsePageTheme(page.themeJson)
    form.bgColor = theme.bgColor
    form.hideNavbar = !!theme.hideNavbar
    form.languageMode = theme.languageMode || 'bilingual'
    form.ogImageUrl = theme.ogImageUrl
  },
  { immediate: true },
)

function onSlugInput(event: Event) {
  form.slug = (event.target as HTMLInputElement).value.toLowerCase().replace(/[^a-z0-9-]/g, '')
}

async function handlePdfUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    errorText.value = isVi.value ? 'Vui lòng chọn file PDF.' : 'Please select a PDF file.'
    return
  }

  errorText.value = ''
  uploadingPdf.value = true
  try {
    const res = await fileApi.uploadFile(file)
    form.cvPdfUrl = res.url
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'PDF upload failed'
  } finally {
    uploadingPdf.value = false
  }
}

async function handleSave() {
  if (!props.page) return
  errorText.value = ''
  if (!form.title.trim()) {
    errorText.value = isVi.value ? 'Tiêu đề không được để trống.' : 'Title is required.'
    return
  }
  const cleanSlug = form.slug.trim()
  if (!/^[a-z0-9-]{1,64}$/.test(cleanSlug)) {
    errorText.value = isVi.value
      ? 'Slug chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang -.'
      : 'Slug must contain only lowercase letters, numbers, and hyphens.'
    return
  }
  if (cleanSlug === 'edit') {
    errorText.value = isVi.value
      ? 'Slug "edit" thuộc đường dẫn hệ thống, vui lòng chọn slug khác.'
      : 'Slug "edit" is reserved, please choose another slug.'
    return
  }
  const ogImageUrl = form.ogImageUrl?.trim()
  if (ogImageUrl && !/^(https?:\/\/|\/api\/files\/)/i.test(ogImageUrl)) {
    errorText.value = isVi.value
      ? 'Ảnh OG phải là đường dẫn https://, http:// hoặc /api/files/.'
      : 'OG image URL must start with https://, http://, or /api/files/.'
    return
  }
  const cvPdfUrl = form.cvPdfUrl.trim()
  if (cvPdfUrl && !/^(https?:\/\/|\/api\/files\/)/i.test(cvPdfUrl)) {
    errorText.value = isVi.value
      ? 'File CV PDF phải là đường dẫn https://, http:// hoặc /api/files/.'
      : 'CV PDF URL must start with https://, http://, or /api/files/.'
    return
  }

  saving.value = true
  try {
    const existingTheme = parsePageTheme(props.page.themeJson)
    const themeJson = serializePageTheme({
      ...existingTheme,
      bgColor: form.bgColor,
      hideNavbar: form.hideNavbar,
      languageMode: form.languageMode,
      ogImageUrl: ogImageUrl || undefined,
    })
    const updated = await pageApi.updatePage(props.page.id, {
      title: form.title.trim(),
      slug: cleanSlug,
      description: form.description.trim(),
      visibility: form.visibility,
      isPrimary: form.isPrimary,
      cvPdfUrl: cvPdfUrl || null,
      themeJson,
    })
    emit('updated', updated)
    emit('close')
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể lưu cài đặt trang.', 'Failed to save page settings')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && page"
      class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      :aria-label="isVi ? 'Cài đặt trang' : 'Page settings'"
      @click.self="!saving && emit('close')"
    >
      <div class="flex max-h-[90vh] w-full max-w-lg flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
              <Settings2 class="size-4" />
            </div>
            <h2 class="text-base font-bold text-slate-950">
              {{ isVi ? 'Cài đặt trang' : 'Page settings' }}
            </h2>
          </div>
          <button
            type="button"
            class="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            :disabled="saving"
            @click="emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>

        <form class="flex-1 space-y-4 overflow-y-auto p-6" @submit.prevent="handleSave">
          <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>{{ isVi ? 'Tiêu đề trang' : 'Page title' }}</span>
            <input
              v-model="form.title"
              type="text"
              required
              maxlength="160"
              class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </label>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>Slug (URL)</span>
              <input
                :value="form.slug"
                type="text"
                required
                maxlength="64"
                class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                @input="onSlugInput"
              />
            </label>

            <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>{{ isVi ? 'Trạng thái hiển thị' : 'Visibility' }}</span>
              <select
                v-model="form.visibility"
                class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              >
                <option value="DRAFT">{{ isVi ? 'Bản nháp (Chỉ mình bạn)' : 'Draft (Private)' }}</option>
                <option value="PUBLIC">{{ isVi ? 'Công khai (Public)' : 'Public' }}</option>
                <option value="UNLISTED">{{ isVi ? 'Ẩn link (Ai có link xem được)' : 'Unlisted (Link only)' }}</option>
              </select>
            </label>
          </div>

          <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>{{ isVi ? 'Mô tả' : 'Description' }}</span>
            <textarea
              v-model="form.description"
              rows="2"
              maxlength="500"
              class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </label>

          <label class="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
            <input v-model="form.isPrimary" type="checkbox" class="rounded border-slate-300 text-blue-600" />
            <span>{{ isVi ? 'Đặt làm trang chính (hiển thị tại /@username)' : 'Set as primary page (served at /@username)' }}</span>
          </label>

          <div class="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>{{ isVi ? 'File CV (PDF)' : 'CV PDF attachment' }}</span>
            <div class="flex items-center gap-1.5">
              <input
                v-model="form.cvPdfUrl"
                type="text"
                placeholder="https://… hoặc tải file PDF lên"
                class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              />
              <button
                type="button"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                :disabled="uploadingPdf"
                @click="pdfInputRef?.click()"
              >
                <Loader2 v-if="uploadingPdf" class="size-3.5 animate-spin" />
                <Upload v-else class="size-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                :disabled="uploadingPdf"
                @click="pdfLibraryOpen = true"
              >
                <FolderOpen class="size-3.5 text-blue-700" />
                <span>{{ isVi ? 'Kho PDF' : 'Library' }}</span>
              </button>
              <button
                v-if="form.cvPdfUrl"
                type="button"
                class="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100"
                @click="form.cvPdfUrl = ''"
              >
                <X class="size-3.5" />
              </button>
            </div>
            <input ref="pdfInputRef" type="file" accept="application/pdf" class="sr-only" @change="handlePdfUpload" />
          </div>

          <div class="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <span class="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {{ isVi ? 'Giao diện & Chia sẻ (Theme)' : 'Page theme & sharing' }}
            </span>

            <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>{{ isVi ? 'Chế độ ngôn ngữ trang' : 'Page language mode' }}</span>
              <select
                v-model="form.languageMode"
                class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-blue-600"
              >
                <option value="bilingual">{{ isVi ? 'Song ngữ VI + EN (Cho phép người xem chuyển)' : 'Bilingual VI + EN (Visitor switcher)' }}</option>
                <option value="vi">{{ isVi ? 'Chỉ Tiếng Việt' : 'Vietnamese only' }}</option>
                <option value="en">{{ isVi ? 'Chỉ Tiếng Anh' : 'English only' }}</option>
              </select>
            </label>

            <ImageField
              v-model="form.ogImageUrl"
              :label="isVi ? 'Ảnh xem trước khi chia sẻ link Zalo/FB (OG Image)' : 'Social share preview image (Zalo / FB / LinkedIn)'"
            />

            <ColorField
              v-model="form.bgColor"
              :label="isVi ? 'Màu nền trang' : 'Page background color'"
            />

            <label class="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input v-model="form.hideNavbar" type="checkbox" class="rounded border-slate-300 text-blue-600" />
              <span>{{ isVi ? 'Ẩn thanh điều hướng (Navbar) khi xem công khai' : 'Hide top navigation bar on public page' }}</span>
            </label>
          </div>

          <p v-if="errorText" role="alert" class="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {{ errorText }}
          </p>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              :disabled="saving"
              @click="emit('close')"
            >
              {{ isVi ? 'Hủy' : 'Cancel' }}
            </button>
            <button
              type="submit"
              class="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              :disabled="saving || uploadingPdf"
            >
              {{ saving ? (isVi ? 'Đang lưu…' : 'Saving…') : (isVi ? 'Lưu cài đặt' : 'Save settings') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <MediaLibraryModal
      :open="pdfLibraryOpen"
      accept="pdf"
      @close="pdfLibraryOpen = false"
      @select="form.cvPdfUrl = $event; pdfLibraryOpen = false"
    />
  </Teleport>
</template>
