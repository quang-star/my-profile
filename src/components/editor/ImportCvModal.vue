<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { JSONContent } from '@tiptap/core'
import {
  AlertTriangle, Check, Code2, Columns2, Cpu, FileCode2, FileImage, FileText, FileUp, Loader2, Palette, Rows3, Sparkles, Upload, X,
} from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { useNodes } from '@/composables/useNodes'
import { aiApi, type ParseCvAiResponse } from '@/services/aiApi'
import type { AiStatusResponse, PageTheme } from '@/types/saas'
import { buildBlocksFromImport, type CvImportResult } from '@/utils/cvImporter'
import { buildTiptapDocFromImport } from '@/utils/cvToTiptap'
import { parseHtmlCv } from '@/utils/htmlCvParser'
import { FONT_OPTIONS } from '@/utils/pageTheme'
import { extractPdfPayloadForAi, parsePdfCv } from '@/utils/pdfCvParser'

const props = withDefaults(
  defineProps<{
    open: boolean
    initialFile?: File | null
    documentMode?: boolean
  }>(),
  {
    initialFile: null,
    documentMode: false,
  },
)

const emit = defineEmits<{
  close: []
  applied: [themePatch: Partial<PageTheme>]
  'import-doc': [payload: {
    doc: JSONContent
    mode: 'replace' | 'append'
    themePatch: Partial<PageTheme>
  }]
}>()

const { isVi } = useI18n()
const { isSuperAdmin } = useAuth()
const { replaceWithImportedBlocks, appendImportedBlocks } = useNodes()
useModalEffects(toRef(props, 'open'), () => !applying.value && emit('close'))

const inputTab = ref<'file' | 'paste'>('file')
const rawHtml = ref('')
const parsing = ref(false)
const streamChars = ref(0)
const applying = ref(false)
const dragOver = ref(false)
const errorText = ref('')
const lastUploadedFile = ref<File | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

// AI Status & Mode
const aiStatus = ref<AiStatusResponse>({ available: false })
const useAiMode = ref(false)
const aiResult = ref<ParseCvAiResponse | null>(null)

// Offline Result
const result = ref<CvImportResult | null>(null)
const selectedPrimary = ref('#1d4ed8')
const selectedBg = ref('#f6f4ef')
const useDetectedSidebar = ref(true)
const applyThemeToPage = ref(true)
const applyMode = ref<'replace' | 'append'>('replace')
const includedIds = ref<Set<string>>(new Set())

const hasResult = computed(() => !!aiResult.value || !!result.value)

const includedCount = computed(() =>
  result.value ? result.value.sections.filter((s) => includedIds.value.has(s.id)).length : 0,
)

const previewBlocksCount = computed(() => {
  if (!result.value || !includedCount.value) return 0
  return buildBlocksFromImport(result.value, {
    primaryColor: selectedPrimary.value,
    bgColor: selectedBg.value,
    includeSectionIds: includedIds.value,
    sidebarBgColor: useDetectedSidebar.value ? result.value.colors.sidebarBgColor : undefined,
    sidebarTextColor: useDetectedSidebar.value ? result.value.colors.sidebarTextColor : undefined,
  }).length
})

const detectedFontLabel = computed(() => {
  if (!result.value?.detectedFont) return null
  return FONT_OPTIONS.find((f) => f.id === result.value!.detectedFont)?.label ?? result.value.detectedFont
})

const AI_RAW_TEXT_LIMIT = 100_000

function compactHtmlForAi(raw: string): string {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<link\b[^>]*href=["']data:[^"']*["'][^>]*>/gi, '')
    .replace(/^[ \t]+/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, AI_RAW_TEXT_LIMIT)
}

function resetState() {
  errorText.value = ''
  result.value = null
  aiResult.value = null
  lastUploadedFile.value = null
  parsing.value = false
  streamChars.value = 0
  applying.value = false
  dragOver.value = false
}

async function loadAiStatus() {
  try {
    const status = await aiApi.getStatus()
    aiStatus.value = status
    useAiMode.value = props.documentMode && status.available
  } catch {
    aiStatus.value = { available: false }
    useAiMode.value = false
  }
}

watch(
  () => [props.open, props.initialFile] as const,
  async ([isOpen, file]) => {
    if (!isOpen) return
    resetState()
    await loadAiStatus()
    if (file) {
      inputTab.value = 'file'
      void handleFile(file)
    }
  },
  { immediate: true },
)

function applyParsedResult(parsed: CvImportResult) {
  aiResult.value = null
  result.value = parsed
  selectedPrimary.value = parsed.colors.primaryColor || '#1d4ed8'
  selectedBg.value = parsed.colors.bgColor || '#f6f4ef'
  useDetectedSidebar.value = !!parsed.colors.sidebarBgColor
  applyThemeToPage.value = true
  includedIds.value = new Set(parsed.sections.map((s) => s.id))
}

function applyAiParsedResult(res: ParseCvAiResponse) {
  result.value = null
  aiResult.value = res
  selectedPrimary.value = res.theme?.primaryColor || '#111827'
  selectedBg.value = res.theme?.bgColor || '#f6f4ef'
  applyThemeToPage.value = true
}

function fileToCompressedImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      try {
        const maxW = 1400
        const scale = img.width > maxW ? maxW / img.width : 1
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas unavailable')
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      } catch (e) {
        reject(e)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Cannot read image file'))
    }
    img.src = url
  })
}

async function handleFile(file: File, forceOffline = false) {
  errorText.value = ''
  lastUploadedFile.value = file
  const lower = file.name.toLowerCase()
  const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf')
  const isHtml = file.type === 'text/html' || lower.endsWith('.html') || lower.endsWith('.htm')
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)

  if (!isPdf && !isHtml && !isImage) {
    errorText.value = isVi.value
      ? 'Hỗ trợ file PDF (.pdf), HTML (.html, .htm) hoặc Ảnh chụp CV (.png, .jpg, .webp).'
      : 'Supported files: PDF, HTML, or CV screenshot (PNG/JPG/WEBP).'
    return
  }

  if (isImage && (!useAiMode.value || !aiStatus.value.available)) {
    errorText.value = isVi.value
      ? 'Nhập bằng ảnh chụp CV cần bật AI Vision (cấu hình trong /admin).'
      : 'Importing from a CV screenshot requires AI Vision mode.'
    return
  }

  parsing.value = true
  streamChars.value = 0
  try {
    if (!forceOffline && useAiMode.value && aiStatus.value.available && props.documentMode) {
      const onProgress = (progress: { chars: number }) => {
        streamChars.value = progress.chars
      }
      if (isPdf) {
        const payload = await extractPdfPayloadForAi(file, 3)
        const res = await aiApi.parseCv(
          {
            sourceType: 'pdf',
            fileName: file.name,
            pageImages: payload.pageImages,
            rawText: payload.rawText,
            colorHints: payload.colorHints,
          },
          onProgress,
        )
        applyAiParsedResult(res)
      } else if (isImage) {
        const dataUrl = await fileToCompressedImageDataUrl(file)
        const res = await aiApi.parseCv(
          {
            sourceType: 'image',
            fileName: file.name,
            pageImages: [dataUrl],
          },
          onProgress,
        )
        applyAiParsedResult(res)
      } else {
        const text = await file.text()
        const res = await aiApi.parseCv(
          {
            sourceType: 'html',
            fileName: file.name,
            rawText: compactHtmlForAi(text),
          },
          onProgress,
        )
        applyAiParsedResult(res)
      }
      return
    }

    if (isPdf) {
      applyParsedResult(await parsePdfCv(file))
    } else if (isHtml) {
      const text = await file.text()
      applyParsedResult(await parseHtmlCv(text, file.name))
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to parse file'
  } finally {
    parsing.value = false
    streamChars.value = 0
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void handleFile(file)
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void handleFile(file)
}

async function parsePastedHtml(forceOffline = false) {
  errorText.value = ''
  if (!rawHtml.value.trim()) {
    errorText.value = isVi.value ? 'Vui lòng dán mã HTML trước khi phân tích.' : 'Please paste HTML code first.'
    return
  }
  parsing.value = true
  streamChars.value = 0
  try {
    if (!forceOffline && useAiMode.value && aiStatus.value.available && props.documentMode) {
      const res = await aiApi.parseCv(
        {
          sourceType: 'html',
          fileName: 'pasted-cv.html',
          rawText: compactHtmlForAi(rawHtml.value),
        },
        (progress) => {
          streamChars.value = progress.chars
        },
      )
      applyAiParsedResult(res)
    } else {
      applyParsedResult(await parseHtmlCv(rawHtml.value, 'pasted-cv.html'))
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to parse HTML'
  } finally {
    parsing.value = false
    streamChars.value = 0
  }
}

function fallbackOffline() {
  if (inputTab.value === 'paste') {
    void parsePastedHtml(true)
  } else if (lastUploadedFile.value) {
    void handleFile(lastUploadedFile.value, true)
  }
}

function toggleSection(id: string) {
  const next = new Set(includedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  includedIds.value = next
}

function selectAllSections(checked: boolean) {
  if (!result.value) return
  includedIds.value = checked ? new Set(result.value.sections.map((s) => s.id)) : new Set()
}

async function handleApplyImport() {
  if (applying.value) return
  errorText.value = ''
  applying.value = true
  try {
    if (aiResult.value) {
      const themePatch: Partial<PageTheme> = applyThemeToPage.value
        ? {
            ...(aiResult.value.theme || {}),
            primaryColor: selectedPrimary.value,
            bgColor: selectedBg.value,
          }
        : {}
      emit('import-doc', {
        doc: aiResult.value.doc,
        mode: applyMode.value,
        themePatch,
      })
      emit('close')
      return
    }

    if (!result.value || !includedCount.value) return
    const themePatch: Partial<PageTheme> = applyThemeToPage.value
      ? {
          primaryColor: selectedPrimary.value,
          bgColor: selectedBg.value,
          fontFamily: result.value.detectedFont,
        }
      : {}

    if (props.documentMode) {
      const doc = buildTiptapDocFromImport(result.value, {
        primaryColor: selectedPrimary.value,
        bgColor: selectedBg.value,
        includeSectionIds: includedIds.value,
        sidebarBgColor: useDetectedSidebar.value ? result.value.colors.sidebarBgColor : undefined,
        sidebarTextColor: useDetectedSidebar.value ? result.value.colors.sidebarTextColor : undefined,
      })
      emit('import-doc', { doc, mode: applyMode.value, themePatch })
      emit('close')
      return
    }

    const blocks = buildBlocksFromImport(result.value, {
      primaryColor: selectedPrimary.value,
      bgColor: selectedBg.value,
      includeSectionIds: includedIds.value,
      sidebarBgColor: useDetectedSidebar.value ? result.value.colors.sidebarBgColor : undefined,
      sidebarTextColor: useDetectedSidebar.value ? result.value.colors.sidebarTextColor : undefined,
    })

    if (!blocks.length) {
      errorText.value = isVi.value ? 'Không có khối nội dung nào để nhập.' : 'No content blocks to import.'
      return
    }

    if (applyMode.value === 'replace') {
      await replaceWithImportedBlocks(blocks)
    } else {
      await appendImportedBlocks(blocks)
    }

    emit('applied', themePatch)
    emit('close')
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Import failed'
  } finally {
    applying.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      data-editor-control
      :aria-label="isVi ? 'Nhập CV từ PDF, Ảnh hoặc HTML' : 'Import CV from PDF, Image or HTML'"
      @click.self="!applying && emit('close')"
    >
      <div class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <FileUp class="size-5" />
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-950">
                {{ isVi ? 'Nhập CV từ PDF / Ảnh / HTML' : 'Import CV from PDF / Image / HTML' }}
              </h2>
              <p class="text-xs text-slate-500">
                {{ isVi ? 'Tự động tách cấu trúc, bố cục cột, cỡ chữ và màu sắc theo mẫu gốc.' : 'Automatically parse sections, layout columns, font sizes and colors.' }}
              </p>
            </div>
          </div>
          <button
            type="button"
            class="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            :disabled="applying"
            @click="emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>

        <!-- Body -->
        <div class="flex-1 space-y-4 overflow-y-auto p-6">
          <!-- Step 1: Input Source -->
          <template v-if="!hasResult">
            <!-- AI Mode Banner -->
            <div
              v-if="documentMode"
              class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs"
              :class="aiStatus.available ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200 bg-slate-50'"
            >
              <div class="flex items-center gap-2.5">
                <Cpu class="size-4 shrink-0" :class="aiStatus.available ? 'text-emerald-700' : 'text-slate-400'" />
                <div>
                  <p class="font-bold text-slate-900">
                    {{
                      aiStatus.available
                        ? (isVi ? 'AI Phân tích CV (Vision)' : 'AI CV Parser')
                        : (isVi ? 'AI Router chưa được kích hoạt' : 'AI Router not configured')
                    }}
                  </p>
                  <p class="text-[11px] text-slate-500">
                    {{
                      aiStatus.available
                        ? (isVi ? 'Nhìn trực tiếp trang PDF/Ảnh để giữ màu sắc, banner, cột & cỡ chữ giống mẫu gốc.' : 'Visually clones PDF/Image layout, colors, banners and typography.')
                        : (isVi ? 'Đang dùng bộ tách Offline. Có thể bật AI Vision trong Quản trị hệ thống.' : 'Using offline parser. Enable AI Vision in Super Admin.')
                    }}
                  </p>
                </div>
              </div>

              <label v-if="aiStatus.available" class="flex cursor-pointer items-center gap-1.5 font-semibold text-emerald-900">
                <input v-model="useAiMode" type="checkbox" class="rounded border-emerald-400 text-emerald-600" />
                <span>{{ isVi ? 'Dùng AI' : 'Use AI' }}</span>
              </label>
              <RouterLink
                v-else-if="isSuperAdmin"
                to="/admin"
                class="rounded-xl border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                @click="emit('close')"
              >
                {{ isVi ? 'Cấu hình AI →' : 'Configure AI →' }}
              </RouterLink>
            </div>

            <div class="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                class="flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors"
                :class="inputTab === 'file' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                @click="inputTab = 'file'"
              >
                <Upload class="size-3.5" />
                <span>{{ isVi ? 'Tải file PDF / Ảnh / HTML' : 'Upload PDF / Image / HTML' }}</span>
              </button>
              <button
                type="button"
                class="flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors"
                :class="inputTab === 'paste' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                @click="inputTab = 'paste'"
              >
                <Code2 class="size-3.5" />
                <span>{{ isVi ? 'Dán mã HTML' : 'Paste HTML' }}</span>
              </button>
            </div>

            <div
              v-if="inputTab === 'file'"
              class="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors"
              :class="dragOver ? 'border-emerald-500 bg-emerald-50/60' : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'"
              @dragover.prevent="dragOver = true"
              @dragleave.prevent="dragOver = false"
              @drop.prevent="onDrop"
            >
              <Loader2 v-if="parsing" class="mb-3 size-8 animate-spin text-emerald-600" />
              <div v-else class="mb-3 flex items-center gap-2.5 text-slate-500">
                <FileText class="size-7 text-rose-500" />
                <FileImage class="size-7 text-emerald-600" />
                <FileCode2 class="size-7 text-blue-600" />
              </div>

              <p class="text-sm font-bold text-slate-900">
                {{
                  parsing
                    ? (useAiMode
                      ? (isVi
                        ? `AI đang đọc & dựng lại mẫu CV…${streamChars > 0 ? ` (${streamChars} ký tự)` : ''}`
                        : `AI is reconstructing CV…${streamChars > 0 ? ` (${streamChars} chars)` : ''}`)
                      : (isVi ? 'Đang phân tích cấu trúc & màu sắc CV…' : 'Analyzing CV structure & colors…'))
                    : (isVi ? 'Kéo thả file .pdf, ảnh chụp (.png/.jpg) hoặc .html vào đây' : 'Drag & drop .pdf, screenshot (.png/.jpg), or .html here')
                }}
              </p>
              <p class="mt-1 max-w-md text-xs text-slate-500">
                {{
                  useAiMode
                    ? (isVi ? 'Chế độ AI Vision có thể mất 5–20 giây để dựng lại chính xác cột, banner và màu sắc.' : 'AI Vision takes 5–20s to reproduce layout, banners and colors.')
                    : (isVi ? 'Hỗ trợ PDF xuất từ TopCV, Canva, Word hoặc trang CV HTML/CSS.' : 'Supports PDF exported from TopCV, Canva, Word, or HTML/CSS resumes.')
                }}
              </p>

              <button
                type="button"
                class="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                :disabled="parsing"
                @click="fileInputRef?.click()"
              >
                <Upload class="size-3.5" />
                <span>{{ isVi ? 'Chọn file từ máy' : 'Choose file' }}</span>
              </button>
              <input
                ref="fileInputRef"
                type="file"
                accept=".pdf,.html,.htm,.png,.jpg,.jpeg,.webp,application/pdf,text/html,image/*"
                class="sr-only"
                @change="onFileChange"
              />
            </div>

            <div v-else class="space-y-3">
              <textarea
                v-model="rawHtml"
                rows="10"
                :placeholder="isVi ? 'Dán toàn bộ mã HTML (<style>...</style><body>...</body>) của CV vào đây...' : 'Paste full HTML CV markup here...'"
                class="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-800 outline-none focus:border-emerald-600 focus:bg-white"
              />
              <div class="flex justify-end">
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  :disabled="parsing"
                  @click="parsePastedHtml(false)"
                >
                  <Loader2 v-if="parsing" class="size-3.5 animate-spin" />
                  <Sparkles v-else class="size-3.5" />
                  <span>
                    {{
                      parsing
                        ? (isVi
                          ? `Đang phân tích…${useAiMode && streamChars > 0 ? ` (${streamChars} ký tự)` : ''}`
                          : `Analyzing…${useAiMode && streamChars > 0 ? ` (${streamChars} chars)` : ''}`)
                        : (isVi ? 'Phân tích HTML' : 'Analyze HTML')
                    }}
                  </span>
                </button>
              </div>
            </div>
          </template>

          <!-- Step 2A: AI Result Preview -->
          <template v-else-if="aiResult">
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs">
              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 font-bold text-white">
                  <Sparkles class="size-3" />
                  AI Parsed
                </span>
                <span class="rounded-full bg-white px-2.5 py-0.5 font-semibold text-slate-700 ring-1 ring-emerald-200">
                  {{ aiResult.doc.content?.length || 0 }} {{ isVi ? 'khối chính' : 'top blocks' }}
                </span>
              </div>
              <button type="button" class="font-semibold text-blue-700 hover:underline" @click="aiResult = null">
                {{ isVi ? 'Chọn file khác' : 'Choose another' }}
              </button>
            </div>

            <div
              v-if="aiResult.notes?.length"
              class="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
            >
              <div v-for="(note, idx) in aiResult.notes" :key="idx" class="flex items-start gap-2">
                <AlertTriangle class="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                <span>{{ note }}</span>
              </div>
            </div>

            <div class="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Palette class="size-4 text-emerald-600" />
                  <span>{{ isVi ? 'Thiết kế AI nhận diện được' : 'AI Detected Page Theme' }}</span>
                </div>
                <label class="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                  <input v-model="applyThemeToPage" type="checkbox" class="rounded border-slate-300 text-emerald-600" />
                  <span>{{ isVi ? 'Áp dụng vào thiết kế trang' : 'Apply to page theme' }}</span>
                </label>
              </div>
              <div class="flex flex-wrap items-center gap-4 text-xs">
                <label class="flex items-center gap-1.5 font-medium text-slate-700">
                  <span>{{ isVi ? 'Màu chủ đạo:' : 'Accent:' }}</span>
                  <input v-model="selectedPrimary" type="color" class="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5" />
                  <span class="font-mono text-[11px] text-slate-500">{{ selectedPrimary }}</span>
                </label>
                <label class="flex items-center gap-1.5 font-medium text-slate-700">
                  <span>{{ isVi ? 'Nền ngoài:' : 'Web Bg:' }}</span>
                  <input v-model="selectedBg" type="color" class="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5" />
                </label>
                <span v-if="aiResult.theme?.fontFamily" class="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                  Font: {{ aiResult.theme.fontFamily }}
                </span>
                <span v-if="aiResult.theme?.pageLayout" class="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                  {{ aiResult.theme.pageLayout }}
                </span>
                <span v-if="aiResult.theme?.lineHeightValue" class="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                  {{ isVi ? 'Giãn dòng' : 'Line' }}: {{ aiResult.theme.lineHeightValue }}x
                </span>
                <span v-if="typeof aiResult.theme?.marginLeft === 'number'" class="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                  {{ isVi ? 'Lề' : 'Margin' }}: {{ aiResult.theme.marginLeft }}px
                </span>
              </div>
            </div>

            <!-- Apply Mode -->
            <div class="grid gap-2 sm:grid-cols-2">
              <label
                class="flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs"
                :class="applyMode === 'replace' ? 'border-emerald-500 bg-emerald-50/50' : 'border-slate-200 bg-white'"
              >
                <input v-model="applyMode" type="radio" value="replace" class="mt-0.5 text-emerald-600" />
                <div>
                  <p class="font-bold text-slate-900">{{ isVi ? 'Thay thế toàn bộ nội dung' : 'Replace entire document' }}</p>
                  <p class="text-[11px] text-slate-500">{{ isVi ? 'Dựng lại toàn bộ CV theo mẫu AI vừa phân tích.' : 'Replace document with AI clone.' }}</p>
                </div>
              </label>
              <label
                class="flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs"
                :class="applyMode === 'append' ? 'border-emerald-500 bg-emerald-50/50' : 'border-slate-200 bg-white'"
              >
                <input v-model="applyMode" type="radio" value="append" class="mt-0.5 text-emerald-600" />
                <div>
                  <p class="font-bold text-slate-900">{{ isVi ? 'Chèn thêm vào cuối trang' : 'Append to document' }}</p>
                  <p class="text-[11px] text-slate-500">{{ isVi ? 'Giữ nguyên nội dung hiện có của bạn.' : 'Keep existing content.' }}</p>
                </div>
              </label>
            </div>
          </template>

          <!-- Step 2B: Offline Result Preview -->
          <template v-else-if="result">
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span class="rounded-full bg-slate-900 px-2.5 py-0.5 font-bold uppercase text-white">
                  {{ result.sourceType }}
                </span>
                <span class="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                  <Columns2 v-if="result.layout === 'two-column'" class="size-3 text-emerald-600" />
                  <Rows3 v-else class="size-3 text-blue-600" />
                  {{
                    result.layout === 'two-column'
                      ? (isVi ? `2 cột (${result.colWidths?.[0]}% / ${result.colWidths?.[1]}%)` : `2 columns (${result.colWidths?.[0]}% / ${result.colWidths?.[1]}%)`)
                      : (isVi ? '1 cột dọc' : 'Single column')
                  }}
                </span>
                <span v-if="detectedFontLabel" class="rounded-full bg-white px-2.5 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">
                  Font: {{ detectedFontLabel }}
                </span>
                <span class="rounded-full bg-white px-2.5 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">
                  {{ includedCount }}/{{ result.sections.length }} {{ isVi ? 'mục' : 'sections' }}
                  <template v-if="!documentMode"> · {{ previewBlocksCount }} blocks</template>
                </span>
              </div>

              <button type="button" class="text-xs font-semibold text-blue-700 hover:underline" @click="result = null">
                {{ isVi ? 'Chọn file khác' : 'Choose another file' }}
              </button>
            </div>

            <div
              v-if="result.warnings.length"
              class="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
            >
              <div v-for="(w, idx) in result.warnings" :key="idx" class="flex items-start gap-2">
                <AlertTriangle class="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                <span>{{ w }}</span>
              </div>
            </div>

            <div class="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Palette class="size-4 text-emerald-600" />
                  <span>{{ isVi ? 'Bảng màu nhận diện được' : 'Detected color palette' }}</span>
                </div>
                <label class="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                  <input v-model="applyThemeToPage" type="checkbox" class="rounded border-slate-300 text-emerald-600" />
                  <span>{{ isVi ? 'Áp dụng vào thiết kế toàn CV' : 'Apply to global page theme' }}</span>
                </label>
              </div>

              <div class="flex flex-wrap items-center gap-4">
                <div class="flex items-center gap-1.5">
                  <span class="text-[11px] font-medium text-slate-500">{{ isVi ? 'Gợi ý:' : 'Palette:' }}</span>
                  <button
                    v-for="hex in result.colors.palette"
                    :key="hex"
                    type="button"
                    class="h-6 w-6 rounded-full border transition-transform hover:scale-110"
                    :class="selectedPrimary.toLowerCase() === hex.toLowerCase() ? 'border-slate-900 ring-2 ring-emerald-500/40' : 'border-slate-300'"
                    :style="{ backgroundColor: hex }"
                    :title="hex"
                    @click="selectedPrimary = hex"
                  />
                </div>

                <label class="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <span>{{ isVi ? 'Màu chủ đạo:' : 'Accent:' }}</span>
                  <input v-model="selectedPrimary" type="color" class="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5" />
                  <span class="font-mono text-[11px] text-slate-500">{{ selectedPrimary }}</span>
                </label>

                <label class="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <span>{{ isVi ? 'Nền:' : 'Bg:' }}</span>
                  <input v-model="selectedBg" type="color" class="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5" />
                </label>

                <label
                  v-if="result.colors.sidebarBgColor"
                  class="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700"
                >
                  <input v-model="useDetectedSidebar" type="checkbox" class="rounded border-slate-300 text-emerald-600" />
                  <span class="inline-block h-3.5 w-3.5 rounded-full border border-slate-300" :style="{ backgroundColor: result.colors.sidebarBgColor }" />
                  <span>{{ isVi ? 'Giữ màu cột trái' : 'Keep sidebar color' }}</span>
                </label>
              </div>
            </div>

            <div v-if="result.sections.length" class="space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold text-slate-800">{{ isVi ? 'Các mục nội dung đã tách' : 'Parsed sections' }}</span>
                <div class="flex items-center gap-2">
                  <button type="button" class="font-semibold text-emerald-700 hover:underline" @click="selectAllSections(true)">
                    {{ isVi ? 'Chọn hết' : 'Select all' }}
                  </button>
                  <span class="text-slate-300">|</span>
                  <button type="button" class="font-medium text-slate-500 hover:underline" @click="selectAllSections(false)">
                    {{ isVi ? 'Bỏ chọn' : 'Clear' }}
                  </button>
                </div>
              </div>

              <div class="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                <label
                  v-for="sec in result.sections"
                  :key="sec.id"
                  class="flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors"
                  :class="includedIds.has(sec.id) ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-white opacity-65'"
                >
                  <input
                    type="checkbox"
                    :checked="includedIds.has(sec.id)"
                    class="mt-0.5 rounded border-slate-300 text-emerald-600"
                    @change="toggleSection(sec.id)"
                  />
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-xs font-bold text-slate-900">{{ sec.title }}</span>
                      <span
                        class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        :class="
                          sec.column === 'left'
                            ? 'bg-indigo-50 text-indigo-700'
                            : sec.column === 'right'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-slate-100 text-slate-600'
                        "
                      >
                        {{
                          sec.column === 'left'
                            ? (isVi ? 'Cột trái' : 'Left col')
                            : sec.column === 'right'
                              ? (isVi ? 'Cột phải' : 'Right col')
                              : (isVi ? 'Toàn trang' : 'Full width')
                        }}
                      </span>
                    </div>
                    <p v-if="sec.previewText" class="mt-0.5 truncate text-[11px] text-slate-500">
                      {{ sec.previewText }}
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <div v-if="result.sections.length" class="grid gap-2 sm:grid-cols-2">
              <label
                class="flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs"
                :class="applyMode === 'replace' ? 'border-emerald-500 bg-emerald-50/50' : 'border-slate-200 bg-white'"
              >
                <input v-model="applyMode" type="radio" value="replace" class="mt-0.5 text-emerald-600" />
                <div>
                  <p class="font-bold text-slate-900">{{ isVi ? 'Thay thế toàn bộ CV' : 'Replace entire CV' }}</p>
                  <p class="text-[11px] text-slate-500">{{ isVi ? 'Có thể bấm Ctrl+Z để hoàn tác nếu muốn.' : 'Supports Ctrl+Z undo anytime.' }}</p>
                </div>
              </label>
              <label
                class="flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs"
                :class="applyMode === 'append' ? 'border-emerald-500 bg-emerald-50/50' : 'border-slate-200 bg-white'"
              >
                <input v-model="applyMode" type="radio" value="append" class="mt-0.5 text-emerald-600" />
                <div>
                  <p class="font-bold text-slate-900">{{ isVi ? 'Chèn thêm vào cuối trang' : 'Append to current CV' }}</p>
                  <p class="text-[11px] text-slate-500">{{ isVi ? 'Giữ nguyên các mục hiện có của bạn.' : 'Keep all your existing sections.' }}</p>
                </div>
              </label>
            </div>
          </template>

          <div v-if="errorText" role="alert" class="space-y-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            <p>{{ errorText }}</p>
            <button
              v-if="useAiMode && !hasResult && (lastUploadedFile || rawHtml.trim())"
              type="button"
              class="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
              @click="fallbackOffline"
            >
              {{ isVi ? 'Thử phân tích Offline (không cần AI)' : 'Try Offline Parser instead' }}
            </button>
          </div>
        </div>

        <!-- Footer -->
        <div class="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
          <button
            type="button"
            class="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            :disabled="applying"
            @click="emit('close')"
          >
            {{ isVi ? 'Đóng' : 'Close' }}
          </button>
          <button
            v-if="hasResult"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            :disabled="applying || (!!result && !includedCount)"
            @click="handleApplyImport"
          >
            <Loader2 v-if="applying" class="size-3.5 animate-spin" />
            <Check v-else class="size-3.5" />
            <span>
              {{
                applying
                  ? (isVi ? 'Đang áp dụng…' : 'Applying…')
                  : aiResult
                    ? (isVi ? 'Áp dụng mẫu AI vào trang' : 'Apply AI layout')
                    : (isVi ? `Áp dụng ${includedCount} mục vào CV` : `Apply ${includedCount} sections`)
              }}
            </span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
