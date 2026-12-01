<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { onBeforeRouteLeave, RouterLink, useRoute, useRouter } from 'vue-router'
import type { JSONContent } from '@tiptap/core'
import { Editor } from '@tiptap/vue-3'
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Eye,
  FileDown,
  FileUp,
  Globe,
  Home,
  Languages,
  LayoutTemplate,
  Loader2,
  Lock,
  Pencil,
  RotateCcw,
  Share2,
  Sparkles,
  Upload,
  X,
} from '@lucide/vue'
import DocEditorSidebar from '@/components/doc-editor/DocEditorSidebar.vue'
import DocumentCanvas from '@/components/doc-editor/DocumentCanvas.vue'
import WordRibbon from '@/components/doc-editor/WordRibbon.vue'
import AiBuilderPanel from '@/components/editor/AiBuilderPanel.vue'
import ImportCvModal from '@/components/editor/ImportCvModal.vue'
import AccountSettingsModal from '@/components/pages/AccountSettingsModal.vue'
import PageSettingsModal from '@/components/pages/PageSettingsModal.vue'
import PublishShareModal from '@/components/pages/PublishShareModal.vue'
import { useAuth } from '@/composables/useAuth'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { createDocumentExtensions } from '@/editor/createDocumentEditor'
import {
  buildDocumentBlockState,
  createStarterDocument,
  extractDocumentState,
} from '@/editor/documentUtils'
import { clearMultiSelection, selectedBlockPos } from '@/editor/editorState'
import { aiApi } from '@/services/aiApi'
import { nodeApi } from '@/services/nodeApi'
import { pageApi } from '@/services/pageApi'
import { superAdminApi } from '@/services/superAdminApi'
import type { BlockState, ContentNode } from '@/types/node'
import {
  parsePageTheme,
  serializePageTheme,
  type PageSummary,
  type PageTheme,
  type UserProfile,
} from '@/types/saas'
import { buildPageThemeStyle } from '@/utils/pageTheme'
import { exportElementToPdf } from '@/utils/pdfExporter'

const route = useRoute()
const router = useRouter()
const { isVi, contentLocale, setLocale, setPageLocaleOverride } = useI18n()
const { user, isSuperAdmin } = useAuth()
const { isLocked } = useFeatureFlags()
const aiCopilotLocked = computed(() => isLocked('aiCopilotEnabled'))
const cvImportLocked = computed(() => isLocked('cvImportEnabled'))
const aiTranslateLocked = computed(() => isLocked('aiTranslateEnabled'))
const pdfExportLocked = computed(() => isLocked('pdfExportEnabled'))

const page = ref<PageSummary | null>(null)
const loading = ref(true)
const errorText = ref('')
const editMode = ref(true)
const settingsOpen = ref(false)
const publishOpen = ref(false)
const accountOpen = ref(false)
const importOpen = ref(false)
const aiBuilderOpen = ref(false)
const lastAiUndoSnapshot = ref<{
  locale: 'vi' | 'en'
  doc: JSONContent
  themeJson: string
} | null>(null)
const importInitialFile = ref<File | null>(null)
const resetConfirmOpen = ref(false)
const resetting = ref(false)
const copiedLink = ref(false)
const adminBusy = ref(false)
const savingTheme = ref(false)
const exportingPdf = ref(false)
const translateMenuOpen = ref(false)
const translating = ref(false)
const translateNotice = ref('')
const translateError = ref('')

// Document state
const docNodeId = ref<string | null>(null)
const docVi = ref<JSONContent>(createStarterDocument('vi'))
const docEn = ref<JSONContent>(createStarterDocument('en'))
const needsInitialReplace = ref(false)
const docDirty = ref(false)
const docSaving = ref(false)
const docSaved = ref(false)
const docSaveError = ref('')

// Inline Title Editing
const editingTitle = ref(false)
const titleDraft = ref('')
const titleInputRef = ref<HTMLInputElement | null>(null)

// Export/Import JSON Modal (SUPER_ADMIN)
const jsonModalMode = ref<'export' | 'import' | null>(null)
const jsonText = ref('')
const jsonError = ref('')
const jsonCopied = ref(false)
const importingJson = ref(false)

let themeSaveTimer: ReturnType<typeof setTimeout> | null = null
let docSaveTimer: ReturnType<typeof setTimeout> | null = null
let isProgrammaticDocUpdate = false

const pageId = computed(() => String(route.params.pageId || ''))
const routeSlug = computed(() => String(route.params.slug || ''))
const workspacePath = computed(() => (user.value?.username ? `/@${user.value.username}/edit` : '/'))
const theme = computed(() => parsePageTheme(page.value?.themeJson))
const themeStyle = computed(() => buildPageThemeStyle(theme.value))
const isLockedSingleLanguage = computed(
  () => theme.value.languageMode === 'vi' || theme.value.languageMode === 'en',
)

const publicPath = computed(() => {
  if (!page.value || !user.value || page.value.ownerId !== user.value.id) return ''
  return page.value.isPrimary && page.value.visibility === 'PUBLIC'
    ? `/@${user.value.username}`
    : `/@${user.value.username}/${page.value.slug}`
})

const editor = new Editor({
  editable: true,
  content: docVi.value,
  extensions: createDocumentExtensions(),
  editorProps: {
    attributes: {
      spellcheck: 'false',
    },
  },
  onUpdate: ({ editor: ed }) => {
    if (isProgrammaticDocUpdate) return
    const json = ed.getJSON()
    if (contentLocale.value === 'vi') docVi.value = json
    else docEn.value = json
    scheduleDocSave()
  },
  onSelectionUpdate: () => {
    selectedBlockPos.value = null
  },
})

function setEditorContentSilently(json: JSONContent) {
  isProgrammaticDocUpdate = true
  try {
    editor.commands.setContent(json, false)
  } finally {
    isProgrammaticDocUpdate = false
  }
}

watch(
  () => theme.value.languageMode,
  (mode) => {
    setPageLocaleOverride(mode === 'vi' || mode === 'en' ? mode : null)
  },
  { immediate: true },
)

watch(contentLocale, (lang) => {
  clearMultiSelection(editor)
  const target = lang === 'vi' ? docVi.value : docEn.value
  setEditorContentSilently(target)
})

watch(editMode, (enabled) => {
  if (!enabled) {
    clearMultiSelection(editor)
  }
  editor.setEditable(enabled)
})

async function flushDocSave(): Promise<boolean> {
  if (docSaveTimer) {
    clearTimeout(docSaveTimer)
    docSaveTimer = null
  }
  if (!docDirty.value || !page.value) return true
  docSaving.value = true
  docSaveError.value = ''
  try {
    const activeJson = editor.getJSON()
    if (contentLocale.value === 'vi') docVi.value = activeJson
    else docEn.value = activeJson

    const state = buildDocumentBlockState(docNodeId.value, docVi.value, docEn.value)
    if (needsInitialReplace.value || !docNodeId.value) {
      const tree = await nodeApi.importNodes(page.value.id, [state])
      docNodeId.value = tree[0]?.id || state.id
      needsInitialReplace.value = false
    } else {
      await nodeApi.updateNode(page.value.id, state.id, {
        id: state.id,
        parentId: null,
        tag: 'document',
        sortOrder: 0,
        attrs: state.attrs,
        contentVi: state.contentVi,
        contentEn: state.contentEn,
      })
    }
    docDirty.value = false
    docSaved.value = true
    return true
  } catch (err) {
    docSaveError.value = err instanceof Error ? err.message : 'Failed to save document'
    return false
  } finally {
    docSaving.value = false
  }
}

function scheduleDocSave() {
  docDirty.value = true
  docSaved.value = false
  docSaveError.value = ''
  if (docSaveTimer) clearTimeout(docSaveTimer)
  docSaveTimer = setTimeout(() => {
    docSaveTimer = null
    void flushDocSave()
  }, 800)
}

async function loadEditorByTarget(id: string, slug: string) {
  loading.value = true
  errorText.value = ''
  try {
    let resolvedId = id
    let meta: PageSummary | null = null

    if (!resolvedId && slug) {
      const myPages = await pageApi.getMyPages()
      const matched = myPages.find((p) => p.slug.toLowerCase() === slug.toLowerCase())
      if (!matched) {
        errorText.value = isVi.value ? 'Không tìm thấy trang CV này.' : 'CV page not found.'
        page.value = null
        return
      }
      resolvedId = matched.id
      meta = matched
    }

    if (!resolvedId) {
      page.value = null
      return
    }

    let tree: ContentNode[]
    if (meta) {
      tree = await nodeApi.getPageTree(resolvedId)
      page.value = meta
    } else {
      const [fetched, fetchedTree] = await Promise.all([
        pageApi.getMyPage(resolvedId),
        nodeApi.getPageTree(resolvedId),
      ])
      page.value = fetched
      tree = fetchedTree
    }

    const extracted = extractDocumentState(tree)
    docNodeId.value = extracted.docNodeId
    docVi.value = extracted.docVi
    docEn.value = extracted.docEn
    needsInitialReplace.value = extracted.isLegacy || !extracted.docNodeId
    docDirty.value = false
    docSaved.value = false
    docSaveError.value = ''

    setEditorContentSilently(contentLocale.value === 'vi' ? docVi.value : docEn.value)
    editMode.value = true
    editor.setEditable(true)
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to load page editor'
    page.value = null
  } finally {
    loading.value = false
  }
}

async function persistThemeJson(nextTheme: PageTheme) {
  if (!page.value) return
  savingTheme.value = true
  try {
    const updated = await pageApi.updatePage(page.value.id, {
      title: page.value.title,
      slug: page.value.slug,
      description: page.value.description,
      visibility: page.value.visibility as 'DRAFT' | 'PUBLIC' | 'UNLISTED',
      isPrimary: page.value.isPrimary,
      cvPdfUrl: page.value.cvPdfUrl || null,
      themeJson: serializePageTheme(nextTheme),
    })
    page.value = updated
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to save theme'
  } finally {
    savingTheme.value = false
  }
}

function handleThemePatch(patch: Partial<PageTheme>, immediate = false) {
  if (!page.value) return
  const merged: PageTheme = {
    ...parsePageTheme(page.value.themeJson),
    ...patch,
  }
  page.value.themeJson = serializePageTheme(merged)

  if (themeSaveTimer) {
    clearTimeout(themeSaveTimer)
    themeSaveTimer = null
  }
  if (immediate) {
    void persistThemeJson(merged)
  } else {
    themeSaveTimer = setTimeout(() => {
      themeSaveTimer = null
      void persistThemeJson(merged)
    }, 350)
  }
}

function handleImportDoc(payload: {
  doc: JSONContent
  mode: 'replace' | 'append'
  themePatch: Partial<PageTheme>
}) {
  if (payload.mode === 'replace') {
    docVi.value = payload.doc
    docEn.value = JSON.parse(JSON.stringify(payload.doc)) as JSONContent
    setEditorContentSilently(payload.doc)
    scheduleDocSave()
    void flushDocSave()
  } else {
    const nodes = Array.isArray(payload.doc.content) ? payload.doc.content : []
    if (nodes.length) {
      editor.chain().focus('end').insertContent(nodes).run()
      const updated = editor.getJSON()
      if (contentLocale.value === 'vi') docVi.value = updated
      else docEn.value = updated
      scheduleDocSave()
      void flushDocSave()
    }
  }

  if (Object.keys(payload.themePatch).length > 0) {
    handleThemePatch(
      {
        ...payload.themePatch,
        ...(payload.themePatch.paperBgColor ? {} : payload.themePatch.bgColor ? { paperBgColor: '#ffffff' } : {}),
      },
      true,
    )
  }
}

function openImportModal(file?: File) {
  if (cvImportLocked.value) return
  importInitialFile.value = file ?? null
  importOpen.value = true
}

function handleAiBuildApply(payload: {
  doc: JSONContent
  themePatch?: Partial<PageTheme>
  targetLocale?: 'vi' | 'en'
}) {
  if (page.value) {
    lastAiUndoSnapshot.value = {
      locale: contentLocale.value,
      doc: JSON.parse(JSON.stringify(contentLocale.value === 'vi' ? docVi.value : docEn.value)) as JSONContent,
      themeJson: page.value.themeJson,
    }
  }
  if (payload.targetLocale && payload.targetLocale !== contentLocale.value && !isLockedSingleLanguage.value) {
    setLocale(payload.targetLocale)
  }
  const activeTarget = isLockedSingleLanguage.value
    ? contentLocale.value
    : (payload.targetLocale || contentLocale.value)
  if (activeTarget === 'vi') docVi.value = payload.doc
  else docEn.value = payload.doc

  setEditorContentSilently(payload.doc)
  docDirty.value = true
  scheduleDocSave()
  void flushDocSave()

  if (payload.themePatch) {
    handleThemePatch(
      {
        ...payload.themePatch,
        ...(payload.themePatch.paperBgColor ? {} : payload.themePatch.bgColor ? { paperBgColor: '#ffffff' } : {}),
      },
      true,
    )
  }
}

async function handleUndoLastAi() {
  const snap = lastAiUndoSnapshot.value
  if (!snap) return
  if (!isLockedSingleLanguage.value && contentLocale.value !== snap.locale) {
    setLocale(snap.locale)
  }
  if (snap.locale === 'vi') docVi.value = snap.doc
  else docEn.value = snap.doc
  setEditorContentSilently(snap.doc)
  docDirty.value = true
  await flushDocSave()
  if (page.value && snap.themeJson) {
    await persistThemeJson(parsePageTheme(snap.themeJson))
  }
  lastAiUndoSnapshot.value = null
  translateNotice.value = isVi.value ? 'Đã khôi phục lại bản trước khi AI sửa!' : 'Restored pre-AI snapshot!'
  setTimeout(() => { translateNotice.value = '' }, 2600)
}

async function handleAiTranslate(target: 'vi' | 'en') {
  if (aiTranslateLocked.value || translating.value) return
  translateMenuOpen.value = false
  translateError.value = ''
  translateNotice.value = ''
  translating.value = true
  try {
    const sourceDoc = JSON.parse(
      JSON.stringify(contentLocale.value === 'vi' ? docVi.value : docEn.value),
    ) as JSONContent
    const res = await aiApi.translateDoc({ doc: sourceDoc, targetLocale: target })
    if (target === 'vi') docVi.value = res.doc
    else docEn.value = res.doc

    if (!isLockedSingleLanguage.value && contentLocale.value !== target) {
      setLocale(target)
    } else {
      setEditorContentSilently(res.doc)
    }
    docDirty.value = true
    await flushDocSave()
    translateNotice.value = isVi.value
      ? `Đã dịch ${res.translatedCount} đoạn sang ${target.toUpperCase()}!`
      : `Translated ${res.translatedCount} segments to ${target.toUpperCase()}!`
    setTimeout(() => { translateNotice.value = '' }, 3200)
  } catch (err) {
    translateError.value = err instanceof Error ? err.message : (isVi.value ? 'Lỗi dịch bằng AI.' : 'AI translation failed.')
    setTimeout(() => { translateError.value = '' }, 4500)
  } finally {
    translating.value = false
  }
}

function syncLanguage(from: 'vi' | 'en', to: 'vi' | 'en') {
  if (from === to) return
  const msg = isVi.value
    ? `Sao chép toàn bộ nội dung ${from.toUpperCase()} sang ${to.toUpperCase()}?`
    : `Copy all ${from.toUpperCase()} content over ${to.toUpperCase()}?`
  if (!window.confirm(msg)) return

  const source = JSON.parse(JSON.stringify(from === 'vi' ? docVi.value : docEn.value)) as JSONContent
  if (to === 'vi') docVi.value = source
  else docEn.value = source

  if (contentLocale.value === to) {
    setEditorContentSilently(source)
  }
  scheduleDocSave()
  void flushDocSave()
}

async function confirmResetDocument() {
  resetting.value = true
  try {
    docVi.value = createStarterDocument('vi')
    docEn.value = createStarterDocument('en')
    setEditorContentSilently(contentLocale.value === 'vi' ? docVi.value : docEn.value)
    docDirty.value = true
    await flushDocSave()
    resetConfirmOpen.value = false
  } finally {
    resetting.value = false
  }
}

function startTitleEdit() {
  if (!page.value) return
  titleDraft.value = page.value.title
  editingTitle.value = true
  void nextTick(() => {
    titleInputRef.value?.focus()
    titleInputRef.value?.select()
  })
}

async function commitTitleEdit() {
  if (!editingTitle.value || !page.value) return
  editingTitle.value = false
  const nextTitle = titleDraft.value.trim()
  if (!nextTitle || nextTitle === page.value.title) return
  const prevTitle = page.value.title
  page.value.title = nextTitle
  try {
    const updated = await pageApi.updatePage(page.value.id, {
      title: nextTitle,
      slug: page.value.slug,
      description: page.value.description,
      visibility: page.value.visibility as 'DRAFT' | 'PUBLIC' | 'UNLISTED',
      isPrimary: page.value.isPrimary,
      cvPdfUrl: page.value.cvPdfUrl || null,
      themeJson: page.value.themeJson,
    })
    page.value = updated
  } catch {
    if (page.value) page.value.title = prevTitle
  }
}

function handlePageMetaUpdated(updated: PageSummary) {
  page.value = updated
  if (route.name === 'page-editor' && user.value?.username && updated.slug !== routeSlug.value) {
    void router.replace(`/@${user.value.username}/${updated.slug}/edit`)
  }
}

function handleAccountUpdated(updated: UserProfile) {
  if (route.name === 'page-editor' && page.value && updated.username) {
    const currentHandle = String(route.params.username || '').toLowerCase()
    if (updated.username.toLowerCase() !== currentHandle) {
      void router.replace(`/@${updated.username}/${page.value.slug}/edit`)
    }
  }
}

watch(
  () => [pageId.value, routeSlug.value] as const,
  ([id, slug]) => {
    if (id || slug) void loadEditorByTarget(id, slug)
  },
  { immediate: true },
)

watchEffect(() => {
  if (page.value) {
    document.title = `${page.value.title} — ${isVi.value ? 'Chỉnh sửa' : 'Editor'}`
  }
})

async function toggleEditMode() {
  if (editMode.value) {
    await flushDocSave()
  }
  editMode.value = !editMode.value
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (docDirty.value || docSaving.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}

onBeforeRouteLeave(async () => {
  await flushDocSave()
  if (themeSaveTimer && page.value) {
    clearTimeout(themeSaveTimer)
    themeSaveTimer = null
    await persistThemeJson(parsePageTheme(page.value.themeJson))
  }
  return true
})

onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  setPageLocaleOverride(null)
  if (themeSaveTimer && page.value) {
    clearTimeout(themeSaveTimer)
    themeSaveTimer = null
    void persistThemeJson(parsePageTheme(page.value.themeJson))
  }
  void flushDocSave()
  editor.destroy()
})

async function copyPublicUrl() {
  if (!publicPath.value) return
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${publicPath.value}`)
    copiedLink.value = true
    setTimeout(() => { copiedLink.value = false }, 1800)
  } catch {
    // ignore
  }
}

async function handleDownloadPdf() {
  if (pdfExportLocked.value || exportingPdf.value) return
  clearMultiSelection(editor)
  const sheetEl = document.querySelector('.cv-doc-sheet') as HTMLElement | null
  if (!sheetEl) return
  exportingPdf.value = true
  errorText.value = ''
  try {
    const bg = theme.value.sheetMode === 'transparent'
      ? (theme.value.bgColor || '#ffffff')
      : (theme.value.paperBgColor || '#ffffff')
    await exportElementToPdf({
      element: sheetEl,
      fileName: `${page.value?.slug || 'cv'}.pdf`,
      backgroundColor: bg,
    })
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to export PDF'
  } finally {
    exportingPdf.value = false
  }
}

async function toggleSuperAdminFlag(field: 'isTemplate' | 'isHomeFeatured') {
  if (!page.value || !isSuperAdmin.value || adminBusy.value) return
  adminBusy.value = true
  try {
    const updated = await superAdminApi.updatePage(page.value.id, {
      [field]: !page.value[field],
    })
    page.value.isTemplate = updated.isTemplate
    page.value.isHomeFeatured = updated.isHomeFeatured
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to update page flags'
  } finally {
    adminBusy.value = false
  }
}

function openExportJson() {
  jsonError.value = ''
  jsonCopied.value = false
  const state = buildDocumentBlockState(docNodeId.value, docVi.value, docEn.value)
  const payload = {
    format: 'portfolio-page-v1',
    theme: parsePageTheme(page.value?.themeJson),
    nodes: [state],
  }
  jsonText.value = JSON.stringify(payload, null, 2)
  jsonModalMode.value = 'export'
}

function openImportJson() {
  jsonError.value = ''
  jsonText.value = ''
  jsonModalMode.value = 'import'
}

async function copyJsonText() {
  try {
    await navigator.clipboard.writeText(jsonText.value)
    jsonCopied.value = true
    setTimeout(() => { jsonCopied.value = false }, 1500)
  } catch {
    // ignore
  }
}

async function handleImportJson() {
  if (!page.value) return
  jsonError.value = ''
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText.value)
  } catch {
    jsonError.value = isVi.value ? 'JSON không hợp lệ.' : 'Invalid JSON syntax.'
    return
  }

  let nodesPayload: BlockState[] | null = null
  let importedTheme: PageTheme | null = null

  if (Array.isArray(parsed)) {
    nodesPayload = parsed as BlockState[]
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as { nodes?: unknown; theme?: unknown }
    if (Array.isArray(obj.nodes)) {
      nodesPayload = obj.nodes as BlockState[]
    }
    if (obj.theme && typeof obj.theme === 'object' && !Array.isArray(obj.theme)) {
      importedTheme = obj.theme as PageTheme
    }
  }

  if (!nodesPayload || nodesPayload.length === 0) {
    jsonError.value = isVi.value
      ? 'JSON phải là mảng BlockState[] hoặc object { nodes, theme? } hợp lệ.'
      : 'JSON must be a BlockState[] array or a { nodes, theme? } object.'
    return
  }

  importingJson.value = true
  try {
    const tree = await nodeApi.importNodes(page.value.id, nodesPayload)
    const extracted = extractDocumentState(tree)
    docNodeId.value = extracted.docNodeId
    docVi.value = extracted.docVi
    docEn.value = extracted.docEn
    needsInitialReplace.value = extracted.isLegacy || !extracted.docNodeId
    setEditorContentSilently(contentLocale.value === 'vi' ? docVi.value : docEn.value)
    docDirty.value = false
    if (importedTheme) {
      await persistThemeJson(importedTheme)
    }
    jsonModalMode.value = null
  } catch (err) {
    jsonError.value = err instanceof Error ? err.message : 'Import failed'
  } finally {
    importingJson.value = false
  }
}
</script>

<template>
  <div
    class="cv-themed-canvas min-h-screen text-zinc-900 antialiased"
    :style="themeStyle"
    :data-font-scale="theme.fontScale || 'md'"
  >
    <!-- Top Header -->
    <header
      class="no-print sticky top-0 z-40 border-b border-zinc-200 bg-white/95 px-3 py-2 backdrop-blur-md sm:px-4"
      data-editor-control
    >
      <div class="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <RouterLink
            :to="workspacePath"
            class="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <ArrowLeft class="size-3.5" />
            <span class="hidden sm:inline">{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
          </RouterLink>

          <template v-if="page">
            <input
              v-if="editingTitle"
              ref="titleInputRef"
              v-model="titleDraft"
              type="text"
              maxlength="160"
              class="w-44 rounded-lg border border-emerald-500 bg-white px-2 py-1 text-xs font-bold text-zinc-950 outline-none sm:w-64"
              @blur="commitTitleEdit"
              @keydown.enter.prevent="commitTitleEdit"
              @keydown.esc.prevent="editingTitle = false"
            />
            <button
              v-else
              type="button"
              class="group inline-flex max-w-44 items-center gap-1 rounded-lg px-1.5 py-1 text-left text-xs font-bold text-zinc-950 hover:bg-zinc-100 sm:max-w-64 sm:text-sm"
              :title="isVi ? 'Nhấn để đổi tên CV' : 'Click to rename CV'"
              @click="startTitleEdit"
            >
              <span class="truncate">{{ page.title }}</span>
              <Pencil class="size-3 shrink-0 text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100" />
            </button>

            <button
              type="button"
              class="cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-bold uppercase transition-opacity hover:opacity-80"
              :class="page.visibility === 'PUBLIC'
                ? 'bg-emerald-50 text-emerald-700'
                : page.visibility === 'UNLISTED'
                  ? 'bg-sky-50 text-sky-700'
                  : 'bg-zinc-100 text-zinc-600'"
              @click="publishOpen = true"
            >
              {{ page.visibility }}
            </button>

            <span class="hidden items-center gap-1 text-[11px] text-zinc-500 md:inline-flex">
              <template v-if="docSaveError">
                <span class="font-medium text-rose-600">{{ isVi ? 'Lỗi lưu' : 'Save failed' }}</span>
                <button type="button" class="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700" @click="flushDocSave">
                  {{ isVi ? 'Thử lại' : 'Retry' }}
                </button>
              </template>
              <template v-else-if="docSaving || savingTheme">{{ isVi ? 'Đang lưu…' : 'Saving…' }}</template>
              <template v-else-if="docDirty">{{ isVi ? 'Chưa lưu…' : 'Unsaved…' }}</template>
              <template v-else-if="docSaved">{{ isVi ? 'Đã lưu' : 'Saved' }}</template>
            </span>
          </template>
        </div>

        <div v-if="page" class="flex flex-wrap items-center gap-1.5">
          <button
            v-if="editMode"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-65"
            :class="aiCopilotLocked
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : aiBuilderOpen
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                : 'border-teal-200 bg-gradient-to-r from-emerald-50 to-teal-50 text-teal-800 hover:from-emerald-100 hover:to-teal-100'"
            :disabled="aiCopilotLocked"
            :title="aiCopilotLocked ? (isVi ? 'Tính năng AI Copilot đang tạm khóa' : 'AI Copilot is temporarily locked') : undefined"
            @click="!aiCopilotLocked && (aiBuilderOpen = !aiBuilderOpen)"
          >
            <Lock v-if="aiCopilotLocked" class="size-3.5" />
            <Sparkles v-else class="size-3.5" :class="aiBuilderOpen ? 'text-white' : 'text-teal-600'" />
            <span>{{ isVi ? 'Build với AI' : 'Build with AI' }}</span>
            <span v-if="aiCopilotLocked" class="rounded-full bg-amber-200/80 px-1.5 py-0.5 font-mono text-[9px] font-bold">Soon</span>
          </button>

          <button
            v-if="editMode"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-65"
            :class="cvImportLocked
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'"
            :disabled="cvImportLocked"
            :title="cvImportLocked ? (isVi ? 'Tính năng nhập PDF/HTML đang tạm khóa' : 'PDF/HTML import is temporarily locked') : undefined"
            @click="openImportModal()"
          >
            <Lock v-if="cvImportLocked" class="size-3.5" />
            <FileUp v-else class="size-3.5" />
            <span>{{ isVi ? 'Nhập HTML/PDF' : 'Import HTML/PDF' }}</span>
            <span v-if="cvImportLocked" class="rounded-full bg-amber-200/80 px-1.5 py-0.5 font-mono text-[9px] font-bold">Soon</span>
          </button>

          <button
            v-if="isLockedSingleLanguage"
            type="button"
            class="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[11px] font-bold text-zinc-700 hover:bg-zinc-100"
            @click="settingsOpen = true"
          >
            <Languages class="size-3.5 text-emerald-700" />
            <span class="hidden sm:inline">{{ theme.languageMode === 'vi' ? 'VI' : 'EN' }}</span>
          </button>
          <div v-else class="relative flex items-center gap-1">
            <div class="flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 text-[11px] font-bold">
              <button
                v-for="lang in (['vi', 'en'] as const)"
                :key="lang"
                type="button"
                class="rounded-lg px-2 py-1 uppercase"
                :class="contentLocale === lang ? 'bg-white text-emerald-700 shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'"
                @click="setLocale(lang)"
              >
                {{ lang }}
              </button>
            </div>

            <button
              v-if="editMode"
              type="button"
              class="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              :disabled="translating"
              :title="isVi ? 'Dịch nhanh sang ngôn ngữ kia (giữ nguyên bố cục)' : 'Quick translate to the other language'"
              @click="translateMenuOpen = !translateMenuOpen"
            >
              <Loader2 v-if="translating" class="size-3.5 animate-spin text-emerald-600" />
              <Languages v-else class="size-3.5 text-emerald-600" />
              <span class="hidden md:inline">{{ translating ? (isVi ? 'Đang dịch…' : 'Translating…') : (isVi ? `Dịch → ${contentLocale === 'vi' ? 'EN' : 'VI'}` : `To ${contentLocale === 'vi' ? 'EN' : 'VI'}`) }}</span>
            </button>

            <div
              v-if="translateMenuOpen"
              class="absolute top-[calc(100%+6px)] right-0 z-50 w-64 space-y-1 rounded-2xl border border-zinc-200 bg-white p-2 text-xs shadow-xl"
            >
              <button
                type="button"
                class="block w-full rounded-xl px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-65"
                :class="aiTranslateLocked ? 'bg-amber-50/70' : 'hover:bg-emerald-50'"
                :disabled="aiTranslateLocked"
                @click="handleAiTranslate(contentLocale === 'vi' ? 'en' : 'vi')"
              >
                <div class="flex items-center justify-between gap-2">
                  <p class="font-bold" :class="aiTranslateLocked ? 'text-amber-900' : 'text-emerald-800'">
                    {{ isVi ? `Dịch bằng AI sang ${contentLocale === 'vi' ? 'English (EN)' : 'Tiếng Việt (VI)'}` : `AI Translate to ${contentLocale === 'vi' ? 'EN' : 'VI'}` }}
                  </p>
                  <span v-if="aiTranslateLocked" class="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-800">
                    <Lock class="size-2.5" /> Soon
                  </span>
                </div>
                <p class="text-[11px] text-zinc-500">
                  {{
                    aiTranslateLocked
                      ? (isVi ? 'Tính năng dịch AI đang tạm khóa.' : 'AI translation is temporarily locked.')
                      : (isVi ? 'Giữ nguyên 100% khung, bảng, cỡ chữ & màu sắc.' : 'Preserves 100% of layout, tables & styling.')
                  }}
                </p>
              </button>
              <button
                type="button"
                class="block w-full rounded-xl px-3 py-2 text-left hover:bg-zinc-50"
                @click="translateMenuOpen = false; syncLanguage(contentLocale, contentLocale === 'vi' ? 'en' : 'vi')"
              >
                <p class="font-semibold text-zinc-800">
                  {{ isVi ? `Chép nguyên sang ${contentLocale === 'vi' ? 'EN' : 'VI'} (không dịch)` : `Copy verbatim to ${contentLocale === 'vi' ? 'EN' : 'VI'}` }}
                </p>
                <p class="text-[11px] text-zinc-500">
                  {{ isVi ? 'Nhân bản nhanh sang bản kia để tự sửa tay.' : 'Clone directly to edit manually.' }}
                </p>
              </button>
            </div>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors"
            :class="editMode ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50' : 'border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800'"
            @click="toggleEditMode"
          >
            <Eye v-if="editMode" class="size-3.5" />
            <Pencil v-else class="size-3.5" />
            <span>{{ editMode ? (isVi ? 'Xem trước' : 'Preview') : (isVi ? 'Chỉnh sửa' : 'Edit') }}</span>
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-65"
            :class="pdfExportLocked
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'"
            :disabled="pdfExportLocked || exportingPdf"
            :title="pdfExportLocked ? (isVi ? 'Tính năng xuất PDF đang tạm khóa' : 'PDF export is temporarily locked') : (isVi ? 'Tải xuống file PDF' : 'Download PDF')"
            @click="handleDownloadPdf"
          >
            <Lock v-if="pdfExportLocked" class="size-3.5" />
            <Loader2 v-else-if="exportingPdf" class="size-3.5 animate-spin" />
            <FileDown v-else class="size-3.5" />
            <span class="hidden sm:inline">
              {{
                pdfExportLocked
                  ? (isVi ? 'PDF tạm khóa' : 'PDF locked')
                  : exportingPdf
                    ? (isVi ? 'Đang xuất…' : 'Exporting…')
                    : (isVi ? 'Tải PDF' : 'Download PDF')
              }}
            </span>
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
            @click="publishOpen = true"
          >
            <Globe v-if="page.visibility === 'DRAFT'" class="size-3.5" />
            <Share2 v-else class="size-3.5" />
            <span>
              {{
                page.visibility === 'DRAFT'
                  ? (isVi ? 'Xuất bản' : 'Publish')
                  : (isVi ? 'Chia sẻ' : 'Share')
              }}
            </span>
          </button>

          <button
            v-if="page.visibility !== 'DRAFT'"
            type="button"
            class="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            :title="isVi ? 'Sao chép link công khai' : 'Copy public link'"
            @click="copyPublicUrl"
          >
            <Check v-if="copiedLink" class="size-3.5 text-emerald-600" />
            <Copy v-else class="size-3.5" />
          </button>

          <RouterLink
            v-if="publicPath"
            :to="publicPath"
            target="_blank"
            class="hidden items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 xl:inline-flex"
          >
            <Eye class="size-3.5" />
            <span>{{ isVi ? 'Mở tab' : 'Open' }}</span>
          </RouterLink>

          <template v-if="isSuperAdmin">
            <span class="mx-0.5 hidden h-4 w-px bg-zinc-200 sm:inline-block" />
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold"
              :class="page.isTemplate ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'"
              :disabled="adminBusy"
              @click="toggleSuperAdminFlag('isTemplate')"
            >
              <LayoutTemplate class="size-3.5" />
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold"
              :class="page.isHomeFeatured ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'"
              :disabled="adminBusy"
              @click="toggleSuperAdminFlag('isHomeFeatured')"
            >
              <Home class="size-3.5" />
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
              @click="openExportJson"
            >
              <Download class="size-3.5" />
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
              @click="openImportJson"
            >
              <Upload class="size-3.5" />
            </button>
          </template>
        </div>
      </div>
    </header>

    <!-- Word Formatting Ribbon -->
    <WordRibbon v-if="!loading && !errorText && editMode" :editor="editor" />

    <div v-if="loading" class="flex items-center justify-center gap-2 py-24 text-sm text-zinc-500">
      <Loader2 class="size-4 animate-spin" />
      <span>{{ isVi ? 'Đang tải trình soạn thảo…' : 'Loading editor…' }}</span>
    </div>

    <div v-else-if="errorText" class="mx-auto max-w-lg px-4 py-16 text-center">
      <p class="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{{ errorText }}</p>
      <RouterLink
        :to="workspacePath"
        class="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white"
      >
        <ArrowLeft class="size-3.5" />
        <span>{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
      </RouterLink>
    </div>

    <!-- Main Workspace: Sidebar + Centered Flexible Sheet -->
    <div v-else class="flex min-h-[calc(100dvh-93px)] items-start">
      <DocEditorSidebar
        v-if="editMode"
        :editor="editor"
        :page="page"
        :theme="theme"
        :saving-theme="savingTheme"
        @update-theme="handleThemePatch($event)"
        @page-updated="handlePageMetaUpdated"
        @open-import="openImportModal($event)"
        @open-full-settings="settingsOpen = true"
        @open-publish="publishOpen = true"
        @sync-language="syncLanguage"
        @request-reset="resetConfirmOpen = true"
      />

      <main class="min-w-0 flex-1 px-3 py-6 sm:px-6 sm:py-8">
        <DocumentCanvas
          :editor="editor"
          :theme="theme"
          :editable="editMode"
          :right-panel-open="editMode && aiBuilderOpen"
        />
      </main>

      <AiBuilderPanel
        v-if="editMode && aiBuilderOpen && page"
        :page-id="page.id"
        :current-doc="contentLocale === 'vi' ? docVi : docEn"
        :current-theme="theme"
        :current-locale="contentLocale"
        :can-undo-ai="Boolean(lastAiUndoSnapshot)"
        @close="aiBuilderOpen = false"
        @apply="handleAiBuildApply"
        @undo-last="handleUndoLastAi"
      />
    </div>

    <ImportCvModal
      :open="importOpen"
      :initial-file="importInitialFile"
      :document-mode="true"
      @close="importOpen = false; importInitialFile = null"
      @import-doc="handleImportDoc"
    />

    <div
      v-if="translateNotice || translateError"
      class="no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-bold shadow-lg"
      :class="translateError ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'"
    >
      {{ translateError || translateNotice }}
    </div>

    <PageSettingsModal
      :open="settingsOpen"
      :page="page"
      @close="settingsOpen = false"
      @updated="handlePageMetaUpdated"
    />

    <PublishShareModal
      :open="publishOpen"
      :page="page"
      :username="page?.ownerId === user?.id ? user?.username : undefined"
      @close="publishOpen = false"
      @updated="handlePageMetaUpdated"
      @open-settings="publishOpen = false; settingsOpen = true"
      @open-account="publishOpen = false; accountOpen = true"
    />

    <AccountSettingsModal
      :open="accountOpen"
      :focus-username="true"
      @close="accountOpen = false"
      @updated="handleAccountUpdated"
    />

    <!-- Reset Confirm Modal -->
    <Teleport to="body">
      <div
        v-if="resetConfirmOpen"
        class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        @click.self="!resetting && (resetConfirmOpen = false)"
      >
        <div class="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <RotateCcw class="size-4" />
              </div>
              <h3 class="text-sm font-bold text-slate-900">
                {{ isVi ? 'Đặt lại về mẫu khởi đầu?' : 'Reset to starter template?' }}
              </h3>
            </div>
            <button type="button" class="rounded-lg p-1 text-slate-400 hover:bg-slate-100" :disabled="resetting" @click="resetConfirmOpen = false">
              <X class="size-4" />
            </button>
          </div>
          <p class="mt-3 text-xs leading-relaxed text-slate-600">
            {{ isVi ? 'Nội dung hiện tại sẽ được thay bằng mẫu Word + 2 cột khởi đầu.' : 'Current document will be replaced with the starter CV layout.' }}
          </p>
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700" :disabled="resetting" @click="resetConfirmOpen = false">
              {{ isVi ? 'Hủy' : 'Cancel' }}
            </button>
            <button type="button" class="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50" :disabled="resetting" @click="confirmResetDocument">
              {{ resetting ? (isVi ? 'Đang đặt lại…' : 'Resetting…') : (isVi ? 'Đặt lại' : 'Reset') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Export / Import JSON Modal (SUPER_ADMIN) -->
    <Teleport to="body">
      <div
        v-if="jsonModalMode"
        class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        @click.self="!importingJson && (jsonModalMode = null)"
      >
        <div class="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 class="text-sm font-bold text-slate-950">
              {{ jsonModalMode === 'export' ? 'Export Document JSON' : 'Import Document JSON' }}
            </h2>
            <button type="button" class="rounded-lg p-1 text-slate-500 hover:bg-slate-100" :disabled="importingJson" @click="jsonModalMode = null">
              <X class="size-4" />
            </button>
          </div>
          <div class="flex-1 space-y-3 overflow-y-auto p-6">
            <textarea
              v-model="jsonText"
              :readonly="jsonModalMode === 'export'"
              rows="14"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 outline-none focus:border-blue-600 focus:bg-white"
            />
            <p v-if="jsonError" class="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{{ jsonError }}</p>
          </div>
          <div class="flex justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
            <button type="button" class="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700" :disabled="importingJson" @click="jsonModalMode = null">
              {{ isVi ? 'Đóng' : 'Close' }}
            </button>
            <button v-if="jsonModalMode === 'export'" type="button" class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white" @click="copyJsonText">
              <Check v-if="jsonCopied" class="size-3.5" />
              <Copy v-else class="size-3.5" />
              <span>{{ jsonCopied ? 'Copied' : 'Copy JSON' }}</span>
            </button>
            <button v-else type="button" class="rounded-xl bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50" :disabled="importingJson" @click="handleImportJson">
              {{ importingJson ? 'Importing…' : 'Import JSON' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
