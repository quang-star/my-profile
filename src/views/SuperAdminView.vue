<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft, Ban, CheckCircle2, ChevronLeft, ChevronRight, Cpu, ExternalLink, Eye, EyeOff, FileText, HardDrive, Home, Languages, LayoutTemplate, Loader2, Lock, LogOut, Pencil, RefreshCw, Search, Shield, SlidersHorizontal, Sparkles, Trash2, Users, Wrench, X,
} from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { superAdminApi } from '@/services/superAdminApi'
import {
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_HOME_CONFIG,
  normalizeFeatureFlags,
  normalizeHomeConfig,
  type AdminOverview,
  type AdminPage,
  type AdminUser,
  type FeatureFlagKey,
  type FeatureFlags,
  type HomeConfig,
  type HomeSectionState,
  type PageVisibility,
  type UserRole,
} from '@/types/saas'
import { formatApiError } from '@/utils/apiErrors'

const PAGE_SIZE = 15

type ConfirmAction =
  | { kind: 'toggleStatus'; user: AdminUser; nextStatus: 'ACTIVE' | 'BANNED' }
  | { kind: 'changeRole'; user: AdminUser; nextRole: UserRole }
  | { kind: 'deletePage'; page: AdminPage }

const route = useRoute()
const router = useRouter()
const { isVi, locale, toggleLocale } = useI18n()
const { user: currentUser, logout } = useAuth()
const { setFeatureFlags } = useFeatureFlags()

const activeTab = ref<'users' | 'pages' | 'home' | 'features' | 'ai'>('users')

// Homepage Visibility Config State
const homeConfigForm = ref<HomeConfig>({ ...DEFAULT_HOME_CONFIG })
const savingHomeConfig = ref(false)
const homeConfigSaveMessage = ref('')

// System Feature Flags & Maintenance State
const featureFlagsForm = ref<FeatureFlags>({ ...DEFAULT_FEATURE_FLAGS })
const savingFeatures = ref(false)
const featuresSaveMessage = ref('')

// AI Router Config State
const aiConfigForm = ref({
  enabled: true,
  baseUrl: 'http://localhost:20128/v1',
  apiKey: '',
  model: 'kr/claude-sonnet-4.5',
})
const aiHasSavedKey = ref(false)
const aiKeyMasked = ref('')
const showAiKey = ref(false)
const availableAiModels = ref<string[]>([])
const testingAi = ref(false)
const savingAi = ref(false)
const aiTestResult = ref<{ ok: boolean; message: string } | null>(null)
const aiSaveMessage = ref('')
const loading = ref(true)
const errorText = ref('')

const overview = ref<AdminOverview | null>(null)
const users = ref<AdminUser[]>([])
const pages = ref<AdminPage[]>([])

const userSearch = ref('')
const userPage = ref(1)
const userEdits = reactive<Record<string, { maxPages: number | string; maxStorageMb: number | string }>>({})
const savingUserId = ref<string | null>(null)

const pageSearch = ref('')
const pageVisibilityFilter = ref('')
const pageTemplateOnly = ref(false)
const pagesPage = ref(1)
const savingPageId = ref<string | null>(null)

const confirmAction = ref<ConfirmAction | null>(null)
const confirming = ref(false)
const confirmOpen = computed(() => !!confirmAction.value)

useModalEffects(confirmOpen, () => {
  if (!confirming.value) confirmAction.value = null
})

function syncUserEdits(list: AdminUser[]) {
  for (const u of list) {
    userEdits[u.id] = {
      maxPages: u.maxPages,
      maxStorageMb: u.maxStorageBytes < 0 ? -1 : Math.round(u.maxStorageBytes / (1024 * 1024)),
    }
  }
}

async function loadAll() {
  loading.value = true
  errorText.value = ''
  try {
    const [ov, usrList, pgList, aiCfg, homeCfg, flagsCfg] = await Promise.all([
      superAdminApi.getOverview(),
      superAdminApi.listUsers(),
      superAdminApi.listPages(),
      superAdminApi.getAiConfig().catch(() => null),
      superAdminApi.getHomeConfig().catch(() => null),
      superAdminApi.getFeatureFlags().catch(() => null),
    ])
    overview.value = ov
    users.value = usrList
    pages.value = pgList
    syncUserEdits(usrList)
    if (aiCfg) {
      aiConfigForm.value.enabled = aiCfg.enabled
      aiConfigForm.value.baseUrl = aiCfg.baseUrl
      aiConfigForm.value.model = aiCfg.model
      aiHasSavedKey.value = aiCfg.hasApiKey
      aiKeyMasked.value = aiCfg.apiKeyMasked
    }
    if (homeCfg) {
      homeConfigForm.value = normalizeHomeConfig(homeCfg)
    }
    if (flagsCfg) {
      const normalizedFlags = normalizeFeatureFlags(flagsCfg)
      featureFlagsForm.value = normalizedFlags
      setFeatureFlags(normalizedFlags)
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to load admin data'
  } finally {
    loading.value = false
  }
}

const homeSectionRows = computed<Array<{ key: keyof HomeConfig; title: string; desc: string }>>(() => [
  {
    key: 'heroPreview',
    title: isVi.value ? 'Hero tương tác & Claim link /@username' : 'Interactive Hero & /@username Claim Bar',
    desc: isVi.value
      ? 'Khi tắt, trang chủ hiển thị cổng Đăng nhập / Mở Studio gọn gàng.'
      : 'When off, the top of the homepage shows a clean Sign-in / Open Studio gateway.',
  },
  {
    key: 'featured',
    title: isVi.value ? 'Trang mẫu nổi bật (Featured Live Page)' : 'Featured Live Page Spotlight',
    desc: isVi.value
      ? 'Hiển thị trang cá nhân tiêu biểu được đánh dấu nổi bật.'
      : 'Showcases the live portfolio marked as Home Featured.',
  },
  {
    key: 'features',
    title: isVi.value ? 'Bento Tính năng (Editor, AI, PDF, VI/EN)' : 'Feature Bento Grid (Editor, AI, PDF, VI/EN)',
    desc: isVi.value
      ? 'Khối giới thiệu các công cụ soạn thảo, AI Copilot và xuất PDF A4.'
      : 'Highlights the document editor, AI Copilot, PDF import, and A4 export.',
  },
  {
    key: 'templates',
    title: isVi.value ? 'Thư viện mẫu công khai (Template Gallery)' : 'Public Template Gallery',
    desc: isVi.value
      ? 'Cho phép khách duyệt, lọc và nhân bản các mẫu CV / Portfolio công khai.'
      : 'Lets visitors browse, filter, and clone public CV & portfolio templates.',
  },
  {
    key: 'howItWorks',
    title: isVi.value ? 'Quy trình 3 bước (How It Works)' : '3-Step Workflow (How It Works)',
    desc: isVi.value
      ? 'Hướng dẫn nhanh 3 bước từ chọn mẫu / import PDF đến xuất bản.'
      : 'Quick 3-step walkthrough from importing a PDF to publishing.',
  },
  {
    key: 'bottomCta',
    title: isVi.value ? 'Banner CTA cuối trang' : 'Bottom Conversion CTA Banner',
    desc: isVi.value
      ? 'Khối kêu gọi tạo tài khoản / mở Studio ở cuối trang chủ.'
      : 'Dark-ink call-to-action band at the bottom of the homepage.',
  },
])

const homeStateOptions = computed<Array<{ value: HomeSectionState; label: string }>>(() => [
  { value: 'visible', label: isVi.value ? 'Bật' : 'Visible' },
  { value: 'coming_soon', label: 'Coming soon' },
  { value: 'hidden', label: isVi.value ? 'Ẩn' : 'Hidden' },
])

function applyHomePreset(preset: 'minimal_coming_soon' | 'full_landing' | 'login_only') {
  homeConfigSaveMessage.value = ''
  if (preset === 'minimal_coming_soon') {
    homeConfigForm.value = { ...DEFAULT_HOME_CONFIG }
  } else if (preset === 'full_landing') {
    homeConfigForm.value = {
      heroPreview: 'visible',
      featured: 'visible',
      features: 'visible',
      templates: 'visible',
      howItWorks: 'visible',
      bottomCta: 'visible',
    }
  } else {
    homeConfigForm.value = {
      heroPreview: 'hidden',
      featured: 'hidden',
      features: 'hidden',
      templates: 'hidden',
      howItWorks: 'hidden',
      bottomCta: 'hidden',
    }
  }
}

async function handleSaveHomeConfig() {
  savingHomeConfig.value = true
  homeConfigSaveMessage.value = ''
  errorText.value = ''
  try {
    const saved = await superAdminApi.updateHomeConfig(homeConfigForm.value)
    homeConfigForm.value = normalizeHomeConfig(saved)
    homeConfigSaveMessage.value = isVi.value ? 'Đã lưu cấu hình hiển thị trang chủ!' : 'Homepage visibility saved!'
    setTimeout(() => { homeConfigSaveMessage.value = '' }, 2500)
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể lưu cấu hình trang chủ.', 'Failed to save homepage config')
  } finally {
    savingHomeConfig.value = false
  }
}

const featureFlagGroups = computed<
  Array<{
    id: string
    title: string
    items: Array<{ key: FeatureFlagKey; label: string; desc: string }>
  }>
>(() => [
  {
    id: 'auth',
    title: isVi.value ? 'Tài khoản & Truy cập' : 'Accounts & Access',
    items: [
      {
        key: 'registrationEnabled',
        label: isVi.value ? 'Cho phép đăng ký tài khoản mới' : 'Allow new account registration',
        desc: isVi.value
          ? 'Tắt để chạy nội bộ/beta: người dùng hiện tại vẫn đăng nhập bình thường, tab Đăng ký hiển thị Coming soon.'
          : 'Turn off for closed beta: existing users can sign in while Sign up shows Coming soon.',
      },
      {
        key: 'googleLoginEnabled',
        label: isVi.value ? 'Đăng nhập bằng Google' : 'Google Sign-In',
        desc: isVi.value
          ? 'Bật/tắt nút Google Sign-In và endpoint xác thực Google.'
          : 'Toggle the Google Sign-In button and backend Google OAuth verification.',
      },
    ],
  },
  {
    id: 'studio',
    title: isVi.value ? 'Công cụ trong Studio & Editor' : 'Studio & Editor Tools',
    items: [
      {
        key: 'aiCopilotEnabled',
        label: isVi.value ? 'AI Copilot (Build với AI)' : 'AI Copilot (Build with AI)',
        desc: isVi.value
          ? 'Trợ lý AI soạn thảo, viết lại bullet và chỉnh bố cục trong Editor.'
          : 'In-editor AI assistant for drafting and editing CVs.',
      },
      {
        key: 'aiTranslateEnabled',
        label: isVi.value ? 'Dịch song ngữ bằng AI (VI ↔ EN)' : 'AI Bilingual Translate (VI ↔ EN)',
        desc: isVi.value
          ? 'Dịch toàn bộ tài liệu giữ nguyên định dạng sang tiếng Việt hoặc tiếng Anh.'
          : 'Translate entire CV documents between Vietnamese and English.',
      },
      {
        key: 'cvImportEnabled',
        label: isVi.value ? 'Nhập CV từ PDF / HTML' : 'Import CV from PDF / HTML',
        desc: isVi.value
          ? 'Nút Import HTML/PDF trong trình soạn thảo và API phân tích CV.'
          : 'HTML/PDF CV importer button and backend CV parser endpoint.',
      },
      {
        key: 'pdfExportEnabled',
        label: isVi.value ? 'Xuất & tải xuống PDF A4' : 'Export & Download A4 PDF',
        desc: isVi.value
          ? 'Nút Tải PDF trong Editor để xuất bản in khổ A4.'
          : 'Download PDF button inside the document editor.',
      },
      {
        key: 'mediaUploadEnabled',
        label: isVi.value ? 'Tải ảnh & tệp lên Kho Media' : 'Upload Images & Files (Media Library)',
        desc: isVi.value
          ? 'Cho phép người dùng upload ảnh avatar, minh họa và file lên hệ thống.'
          : 'Allow users to upload images and files to the media library.',
      },
    ],
  },
  {
    id: 'public',
    title: isVi.value ? 'Trang công khai & Mẫu' : 'Public Pages & Templates',
    items: [
      {
        key: 'publicTemplatesEnabled',
        label: isVi.value ? 'Dùng / nhân bản Mẫu công khai' : 'Use / Clone Public Templates',
        desc: isVi.value
          ? 'Cho phép tạo trang mới từ thư viện mẫu trên Trang chủ và modal Tạo bản mới.'
          : 'Allow creating pages from public templates on Homepage and Create modal.',
      },
      {
        key: 'publicContactEnabled',
        label: isVi.value ? 'Form liên hệ trên trang cá nhân' : 'Public Contact Form',
        desc: isVi.value
          ? 'Cho phép khách gửi tin nhắn liên hệ trên các trang /@username.'
          : 'Allow visitors to submit contact messages on /@username pages.',
      },
    ],
  },
])

function applyFeaturePreset(preset: 'enable_all' | 'closed_beta') {
  featuresSaveMessage.value = ''
  if (preset === 'enable_all') {
    featureFlagsForm.value = { ...DEFAULT_FEATURE_FLAGS }
  } else {
    featureFlagsForm.value = {
      ...DEFAULT_FEATURE_FLAGS,
      registrationEnabled: false,
      aiCopilotEnabled: false,
      aiTranslateEnabled: false,
      maintenanceMode: false,
      maintenanceMessage: featureFlagsForm.value.maintenanceMessage,
    }
  }
}

async function handleSaveFeatureFlags() {
  savingFeatures.value = true
  featuresSaveMessage.value = ''
  errorText.value = ''
  try {
    const saved = await superAdminApi.updateFeatureFlags(featureFlagsForm.value)
    const normalized = normalizeFeatureFlags(saved)
    featureFlagsForm.value = normalized
    setFeatureFlags(normalized)
    featuresSaveMessage.value = isVi.value
      ? 'Đã lưu cấu hình tính năng & hệ thống!'
      : 'Feature flags & system settings saved!'
    setTimeout(() => { featuresSaveMessage.value = '' }, 2500)
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể lưu cấu hình tính năng.', 'Failed to save feature flags')
  } finally {
    savingFeatures.value = false
  }
}

async function handleTestAiConnection() {
  testingAi.value = true
  aiTestResult.value = null
  try {
    const res = await superAdminApi.testAiConfig({
      baseUrl: aiConfigForm.value.baseUrl.trim() || undefined,
      apiKey: aiConfigForm.value.apiKey.trim() || undefined,
    })
    aiTestResult.value = { ok: res.ok, message: res.message }
    if (res.models?.length) {
      availableAiModels.value = res.models
    }
  } catch (err) {
    aiTestResult.value = { ok: false, message: err instanceof Error ? err.message : 'Test failed' }
  } finally {
    testingAi.value = false
  }
}

async function handleSaveAiConfig(clearApiKey = false) {
  savingAi.value = true
  aiSaveMessage.value = ''
  errorText.value = ''
  try {
    const updated = await superAdminApi.updateAiConfig({
      enabled: aiConfigForm.value.enabled,
      baseUrl: aiConfigForm.value.baseUrl.trim(),
      model: aiConfigForm.value.model.trim(),
      ...(clearApiKey ? { clearApiKey: true } : aiConfigForm.value.apiKey.trim() ? { apiKey: aiConfigForm.value.apiKey.trim() } : {}),
    })
    aiConfigForm.value.enabled = updated.enabled
    aiConfigForm.value.baseUrl = updated.baseUrl
    aiConfigForm.value.model = updated.model
    aiConfigForm.value.apiKey = ''
    aiHasSavedKey.value = updated.hasApiKey
    aiKeyMasked.value = updated.apiKeyMasked
    aiSaveMessage.value = isVi.value ? 'Đã lưu cấu hình AI Router!' : 'AI Router settings saved!'
    setTimeout(() => { aiSaveMessage.value = '' }, 2500)
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể lưu cấu hình AI.', 'Failed to save AI config')
  } finally {
    savingAi.value = false
  }
}

onMounted(() => {
  const tab = String(route.query.tab || '').trim().toLowerCase()
  if (tab === 'users' || tab === 'pages' || tab === 'home' || tab === 'features' || tab === 'ai') {
    activeTab.value = tab
  }
  void loadAll()
})

const filteredUsers = computed(() => {
  const q = userSearch.value.trim().toLowerCase()
  if (!q) return users.value
  return users.value.filter(
    (u) =>
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q),
  )
})

const totalUserPages = computed(() => Math.max(1, Math.ceil(filteredUsers.value.length / PAGE_SIZE)))
const paginatedUsers = computed(() => {
  const start = (userPage.value - 1) * PAGE_SIZE
  return filteredUsers.value.slice(start, start + PAGE_SIZE)
})

const filteredPages = computed(() => {
  const q = pageSearch.value.trim().toLowerCase()
  return pages.value.filter((p) => {
    if (pageVisibilityFilter.value && p.visibility !== pageVisibilityFilter.value) return false
    if (pageTemplateOnly.value && !p.isTemplate) return false
    if (q && !p.ownerUsername.toLowerCase().includes(q) && !p.title.toLowerCase().includes(q) && !p.slug.toLowerCase().includes(q)) {
      return false
    }
    return true
  })
})

const totalPagesListPages = computed(() => Math.max(1, Math.ceil(filteredPages.value.length / PAGE_SIZE)))
const paginatedPages = computed(() => {
  const start = (pagesPage.value - 1) * PAGE_SIZE
  return filteredPages.value.slice(start, start + PAGE_SIZE)
})

watch(userSearch, () => { userPage.value = 1 })
watch([pageSearch, pageVisibilityFilter, pageTemplateOnly], () => { pagesPage.value = 1 })

async function saveUserQuota(u: AdminUser) {
  const edit = userEdits[u.id]
  if (!edit) return
  const rawMaxPages = String(edit.maxPages ?? '').trim()
  const rawMaxStorageMb = String(edit.maxStorageMb ?? '').trim()
  const parsedPages = Number(rawMaxPages)
  const parsedStorageMb = Number(rawMaxStorageMb)

  if (
    rawMaxPages === '' || rawMaxStorageMb === '' ||
    !Number.isInteger(parsedPages) || parsedPages < -1 ||
    !Number.isInteger(parsedStorageMb) || parsedStorageMb < -1
  ) {
    errorText.value = isVi.value
      ? 'Quota phải là số nguyên >= -1 (-1 = không giới hạn).'
      : 'Quota values must be integers >= -1 (-1 = unlimited).'
    return
  }

  savingUserId.value = u.id
  errorText.value = ''
  try {
    const maxStorageBytes = parsedStorageMb < 0 ? -1 : parsedStorageMb * 1024 * 1024
    const updated = await superAdminApi.updateUser(u.id, {
      maxPages: parsedPages,
      maxStorageBytes,
    })
    const idx = users.value.findIndex((item) => item.id === u.id)
    if (idx >= 0) users.value[idx] = updated
    userEdits[u.id] = {
      maxPages: updated.maxPages,
      maxStorageMb: updated.maxStorageBytes < 0 ? -1 : Math.round(updated.maxStorageBytes / (1024 * 1024)),
    }
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể cập nhật quota.', 'Failed to update user quota')
  } finally {
    savingUserId.value = null
  }
}

function requestToggleUserStatus(u: AdminUser) {
  if (u.id === currentUser.value?.id) return
  const nextStatus = u.status === 'ACTIVE' ? 'BANNED' : 'ACTIVE'
  confirmAction.value = { kind: 'toggleStatus', user: u, nextStatus }
}

function requestChangeUserRole(u: AdminUser, nextRole: UserRole) {
  if (u.id === currentUser.value?.id || u.role === nextRole) return
  confirmAction.value = { kind: 'changeRole', user: u, nextRole }
}

function requestDeletePage(p: AdminPage) {
  confirmAction.value = { kind: 'deletePage', page: p }
}

async function executeConfirmedAction() {
  const action = confirmAction.value
  if (!action || confirming.value) return
  confirming.value = true
  errorText.value = ''

  try {
    if (action.kind === 'toggleStatus') {
      savingUserId.value = action.user.id
      const updated = await superAdminApi.updateUser(action.user.id, { status: action.nextStatus })
      const idx = users.value.findIndex((item) => item.id === action.user.id)
      if (idx >= 0) users.value[idx] = updated
      overview.value = await superAdminApi.getOverview()
    } else if (action.kind === 'changeRole') {
      savingUserId.value = action.user.id
      const updated = await superAdminApi.updateUser(action.user.id, { role: action.nextRole })
      const idx = users.value.findIndex((item) => item.id === action.user.id)
      if (idx >= 0) users.value[idx] = updated
    } else if (action.kind === 'deletePage') {
      savingPageId.value = action.page.id
      await superAdminApi.deletePage(action.page.id)
      pages.value = pages.value.filter((item) => item.id !== action.page.id)
      overview.value = await superAdminApi.getOverview()
      if (pagesPage.value > totalPagesListPages.value) {
        pagesPage.value = totalPagesListPages.value
      }
    }
    confirmAction.value = null
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Thao tác quản trị thất bại.', 'Admin action failed')
  } finally {
    confirming.value = false
    savingUserId.value = null
    savingPageId.value = null
  }
}

async function togglePageTemplate(p: AdminPage) {
  savingPageId.value = p.id
  errorText.value = ''
  try {
    const updated = await superAdminApi.updatePage(p.id, { isTemplate: !p.isTemplate })
    const idx = pages.value.findIndex((item) => item.id === p.id)
    if (idx >= 0) pages.value[idx] = updated
    overview.value = await superAdminApi.getOverview()
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to update template flag'
  } finally {
    savingPageId.value = null
  }
}

async function togglePageHomeFeatured(p: AdminPage) {
  savingPageId.value = p.id
  errorText.value = ''
  try {
    const updated = await superAdminApi.updatePage(p.id, { isHomeFeatured: !p.isHomeFeatured })
    for (const item of pages.value) {
      if (updated.isHomeFeatured) item.isHomeFeatured = item.id === updated.id
      else if (item.id === updated.id) item.isHomeFeatured = false
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to update home featured'
  } finally {
    savingPageId.value = null
  }
}

async function changePageVisibility(p: AdminPage, visibility: PageVisibility) {
  savingPageId.value = p.id
  errorText.value = ''
  try {
    const updated = await superAdminApi.updatePage(p.id, { visibility })
    const idx = pages.value.findIndex((item) => item.id === p.id)
    if (idx >= 0) pages.value[idx] = updated
    overview.value = await superAdminApi.getOverview()
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : 'Failed to update visibility'
  } finally {
    savingPageId.value = null
  }
}

function handleLogout() {
  logout()
  void router.push('/')
}
</script>

<template>
  <div class="min-h-screen bg-[#f6f4ef] text-zinc-900">
    <header class="border-b border-zinc-200 bg-white">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div class="flex items-center gap-3">
          <RouterLink
            :to="currentUser?.username ? `/@${currentUser.username}/edit` : '/'"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <ArrowLeft class="size-3.5" />
            <span>{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
          </RouterLink>
          <div class="flex items-center gap-2">
            <Shield class="size-5 text-indigo-600" />
            <h1 class="text-base font-bold text-zinc-950">
              {{ isVi ? 'Quản trị hệ thống' : 'Super Admin Panel' }}
            </h1>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            @click="toggleLocale"
          >
            <Languages class="size-3.5 text-zinc-500" />
            <span>{{ locale.toUpperCase() }}</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            @click="handleLogout"
          >
            <LogOut class="size-3.5" />
            <span>{{ isVi ? 'Đăng xuất' : 'Sign out' }}</span>
          </button>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <p v-if="errorText" role="alert" class="rounded-2xl bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
        {{ errorText }}
      </p>

      <!-- 4 Overview Cards -->
      <div v-if="overview" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-2xl border border-zinc-200 bg-white p-5">
          <div class="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>{{ isVi ? 'Người dùng' : 'Users' }}</span>
            <Users class="size-4 text-blue-600" />
          </div>
          <div class="mt-2 font-mono text-2xl font-bold text-zinc-950">{{ overview.totalUsers }}</div>
          <div class="mt-1 text-[11px] text-zinc-500">
            {{ overview.activeUsers }} active · {{ overview.bannedUsers }} banned
          </div>
        </div>

        <div class="rounded-2xl border border-zinc-200 bg-white p-5">
          <div class="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>{{ isVi ? 'Tổng số trang' : 'Total pages' }}</span>
            <FileText class="size-4 text-sky-600" />
          </div>
          <div class="mt-2 font-mono text-2xl font-bold text-zinc-950">{{ overview.totalPages }}</div>
          <div class="mt-1 text-[11px] text-zinc-500">
            {{ overview.publicPages }} {{ isVi ? 'công khai' : 'public' }}
          </div>
        </div>

        <div class="rounded-2xl border border-zinc-200 bg-white p-5">
          <div class="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>{{ isVi ? 'Mẫu hệ thống' : 'System templates' }}</span>
            <LayoutTemplate class="size-4 text-indigo-600" />
          </div>
          <div class="mt-2 font-mono text-2xl font-bold text-zinc-950">{{ overview.templatePages }}</div>
          <div class="mt-1 text-[11px] text-zinc-500">
            {{ isVi ? 'Sẵn sàng để nhân bản' : 'Cloneable templates' }}
          </div>
        </div>

        <div class="rounded-2xl border border-zinc-200 bg-white p-5">
          <div class="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>{{ isVi ? 'Dung lượng đã dùng' : 'Storage used' }}</span>
            <HardDrive class="size-4 text-amber-600" />
          </div>
          <div class="mt-2 font-mono text-2xl font-bold text-zinc-950">
            {{ (overview.totalStorageBytes / (1024 * 1024)).toFixed(2) }} MB
          </div>
          <div class="mt-1 text-[11px] text-zinc-500">{{ isVi ? 'Tổng toàn hệ thống' : 'Across all users' }}</div>
        </div>
      </div>

      <!-- Tabs -->
      <div class="flex flex-wrap gap-2 border-b border-zinc-200">
        <button
          type="button"
          class="border-b-2 px-4 py-2.5 text-xs font-bold transition-colors"
          :class="activeTab === 'users' ? 'border-blue-700 text-blue-700' : 'border-transparent text-zinc-500 hover:text-zinc-900'"
          @click="activeTab = 'users'"
        >
          {{ isVi ? 'Người dùng' : 'Users' }} ({{ users.length }})
        </button>
        <button
          type="button"
          class="border-b-2 px-4 py-2.5 text-xs font-bold transition-colors"
          :class="activeTab === 'pages' ? 'border-blue-700 text-blue-700' : 'border-transparent text-zinc-500 hover:text-zinc-900'"
          @click="activeTab = 'pages'"
        >
          {{ isVi ? 'Trang & Mẫu' : 'Pages & Templates' }} ({{ pages.length }})
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold transition-colors"
          :class="activeTab === 'home' ? 'border-blue-700 text-blue-700' : 'border-transparent text-zinc-500 hover:text-zinc-900'"
          @click="activeTab = 'home'"
        >
          <SlidersHorizontal class="size-3.5" />
          <span>{{ isVi ? 'Trang chủ' : 'Homepage' }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold transition-colors"
          :class="activeTab === 'features' ? 'border-indigo-700 text-indigo-700' : 'border-transparent text-zinc-500 hover:text-zinc-900'"
          @click="activeTab = 'features'"
        >
          <Lock class="size-3.5" />
          <span>{{ isVi ? 'Tính năng & Bảo trì' : 'Features & Maintenance' }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold transition-colors"
          :class="activeTab === 'ai' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-zinc-500 hover:text-zinc-900'"
          @click="activeTab = 'ai'"
        >
          <Sparkles class="size-3.5" />
          <span>{{ isVi ? 'Cấu hình AI (Router & Model)' : 'AI Config (Router & Model)' }}</span>
        </button>
      </div>

      <!-- Users Tab -->
      <section v-if="activeTab === 'users'" class="space-y-4">
        <label class="flex max-w-sm items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2">
          <Search class="size-4 text-zinc-400" />
          <input
            v-model="userSearch"
            type="search"
            :placeholder="isVi ? 'Tìm username, email…' : 'Search username, email…'"
            class="w-full bg-transparent text-xs outline-none"
          />
        </label>

        <div class="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
          <table class="w-full min-w-[760px] text-left text-xs">
            <thead class="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500">
              <tr>
                <th class="px-4 py-3">User</th>
                <th class="px-4 py-3">Role / Status</th>
                <th class="px-4 py-3">{{ isVi ? 'Đang dùng' : 'Usage' }}</th>
                <th class="px-4 py-3">{{ isVi ? 'Giới hạn (Max Pages / MB)' : 'Quota (Max Pages / MB)' }}</th>
                <th class="px-4 py-3 text-right">{{ isVi ? 'Thao tác' : 'Actions' }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-zinc-100">
              <tr v-for="u in paginatedUsers" :key="u.id" class="hover:bg-zinc-50/70">
                <td class="px-4 py-3">
                  <div class="font-bold text-zinc-950">@{{ u.username }}</div>
                  <div class="text-[11px] text-zinc-500">{{ u.displayName }} · {{ u.email }}</div>
                </td>
                <td class="px-4 py-3">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <select
                      :value="u.role"
                      :disabled="u.id === currentUser?.id || savingUserId === u.id"
                      class="rounded-lg border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-800 disabled:opacity-60"
                      :aria-label="isVi ? `Quyền của ${u.username}` : `Role for ${u.username}`"
                      @change="requestChangeUserRole(u, ($event.target as HTMLSelectElement).value as UserRole); ($event.target as HTMLSelectElement).value = u.role"
                    >
                      <option value="USER">USER</option>
                      <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                    </select>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      :class="u.status === 'ACTIVE' ? 'bg-blue-50 text-blue-700' : 'bg-rose-50 text-rose-700'"
                    >
                      {{ u.status }}
                    </span>
                  </div>
                </td>
                <td class="px-4 py-3 font-mono text-[11px] text-zinc-600">
                  <div>{{ u.usedPages }} pages</div>
                  <div>{{ (u.usedStorageBytes / (1024 * 1024)).toFixed(2) }} MB</div>
                </td>
                <td class="px-4 py-3">
                  <div v-if="userEdits[u.id]" class="flex items-center gap-1.5">
                    <input
                      v-model.number="userEdits[u.id]!.maxPages"
                      type="number"
                      min="-1"
                      class="w-16 rounded-lg border border-zinc-200 px-2 py-1 font-mono text-xs"
                      :title="isVi ? '-1 = không giới hạn' : '-1 = unlimited'"
                    />
                    <span class="text-zinc-400">/</span>
                    <input
                      v-model.number="userEdits[u.id]!.maxStorageMb"
                      type="number"
                      min="-1"
                      class="w-16 rounded-lg border border-zinc-200 px-2 py-1 font-mono text-xs"
                      :title="isVi ? 'MB (-1 = không giới hạn)' : 'MB (-1 = unlimited)'"
                    />
                    <button
                      type="button"
                      class="rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                      :disabled="savingUserId === u.id"
                      @click="saveUserQuota(u)"
                    >
                      {{ isVi ? 'Lưu' : 'Save' }}
                    </button>
                  </div>
                </td>
                <td class="px-4 py-3 text-right">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                    :class="u.status === 'ACTIVE' ? 'border-rose-200 text-rose-700 hover:bg-rose-50' : 'border-blue-200 text-blue-700 hover:bg-blue-50'"
                    :disabled="u.id === currentUser?.id || savingUserId === u.id"
                    @click="requestToggleUserStatus(u)"
                  >
                    <Ban v-if="u.status === 'ACTIVE'" class="size-3" />
                    <CheckCircle2 v-else class="size-3" />
                    <span>{{ u.status === 'ACTIVE' ? (isVi ? 'Khóa' : 'Ban') : (isVi ? 'Mở khóa' : 'Unban') }}</span>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="totalUserPages > 1" class="flex items-center justify-between text-xs text-zinc-600">
          <span>
            {{ isVi ? `Trang ${userPage} / ${totalUserPages} (${filteredUsers.length} người dùng)` : `Page ${userPage} of ${totalUserPages} (${filteredUsers.length} users)` }}
          </span>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium hover:bg-zinc-50 disabled:opacity-40"
              :disabled="userPage <= 1"
              @click="userPage--"
            >
              <ChevronLeft class="size-3.5" />
              <span>{{ isVi ? 'Trước' : 'Prev' }}</span>
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium hover:bg-zinc-50 disabled:opacity-40"
              :disabled="userPage >= totalUserPages"
              @click="userPage++"
            >
              <span>{{ isVi ? 'Sau' : 'Next' }}</span>
              <ChevronRight class="size-3.5" />
            </button>
          </div>
        </div>
      </section>

      <!-- Pages & Templates Tab -->
      <section v-else-if="activeTab === 'pages'" class="space-y-4">
        <div class="flex flex-wrap items-center gap-3">
          <label class="flex min-w-56 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2">
            <Search class="size-4 text-zinc-400" />
            <input
              v-model="pageSearch"
              type="search"
              :placeholder="isVi ? 'Tìm theo user, tiêu đề, slug…' : 'Search user, title, slug…'"
              class="w-full bg-transparent text-xs outline-none"
            />
          </label>
          <select
            v-model="pageVisibilityFilter"
            class="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium"
          >
            <option value="">{{ isVi ? 'Tất cả trạng thái' : 'All visibilities' }}</option>
            <option value="PUBLIC">PUBLIC</option>
            <option value="UNLISTED">UNLISTED</option>
            <option value="DRAFT">DRAFT</option>
          </select>
          <label class="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium">
            <input v-model="pageTemplateOnly" type="checkbox" class="rounded border-zinc-300 text-blue-600" />
            <span>{{ isVi ? 'Chỉ xem Templates' : 'Templates only' }}</span>
          </label>
        </div>

        <div class="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
          <table class="w-full min-w-[780px] text-left text-xs">
            <thead class="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500">
              <tr>
                <th class="px-4 py-3">{{ isVi ? 'Trang' : 'Page' }}</th>
                <th class="px-4 py-3">{{ isVi ? 'Trạng thái' : 'Visibility' }}</th>
                <th class="px-4 py-3">{{ isVi ? 'Đặc quyền' : 'Flags' }}</th>
                <th class="px-4 py-3">{{ isVi ? 'Lượt xem' : 'Views' }}</th>
                <th class="px-4 py-3 text-right">{{ isVi ? 'Mở' : 'Open' }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-zinc-100">
              <tr v-for="p in paginatedPages" :key="p.id" class="hover:bg-zinc-50/70">
                <td class="px-4 py-3">
                  <div class="font-bold text-zinc-950">{{ p.title }}</div>
                  <div class="font-mono text-[11px] text-zinc-500">/@{{ p.ownerUsername }}/{{ p.slug }}</div>
                </td>
                <td class="px-4 py-3">
                  <select
                    :value="p.visibility"
                    :disabled="savingPageId === p.id"
                    class="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-semibold"
                    @change="changePageVisibility(p, ($event.target as HTMLSelectElement).value as PageVisibility)"
                  >
                    <option value="PUBLIC">PUBLIC</option>
                    <option value="UNLISTED">UNLISTED</option>
                    <option value="DRAFT">DRAFT</option>
                  </select>
                </td>
                <td class="px-4 py-3">
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold"
                      :class="p.isTemplate ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'"
                      :disabled="savingPageId === p.id"
                      @click="togglePageTemplate(p)"
                    >
                      <LayoutTemplate class="size-3" />
                      <span>Template</span>
                    </button>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold"
                      :class="p.isHomeFeatured ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'"
                      :disabled="savingPageId === p.id"
                      @click="togglePageHomeFeatured(p)"
                    >
                      <Home class="size-3" />
                      <span>{{ isVi ? 'Trang chủ /' : 'Home /' }}</span>
                    </button>
                  </div>
                </td>
                <td class="px-4 py-3 font-mono text-zinc-600">{{ p.viewCount }}</td>
                <td class="px-4 py-3 text-right">
                  <div class="inline-flex items-center gap-1.5">
                    <RouterLink
                      :to="`/@${p.ownerUsername}/${p.slug}`"
                      target="_blank"
                      class="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-50"
                      :title="isVi ? 'Xem trang' : 'View'"
                    >
                      <ExternalLink class="size-3.5" />
                    </RouterLink>
                    <RouterLink
                      :to="`/editor/${p.id}`"
                      class="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-50"
                      :title="isVi ? 'Sửa trang' : 'Edit'"
                    >
                      <Pencil class="size-3.5" />
                    </RouterLink>
                    <button
                      type="button"
                      class="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                      :disabled="savingPageId === p.id"
                      :title="isVi ? 'Xóa trang' : 'Delete page'"
                      @click="requestDeletePage(p)"
                    >
                      <Trash2 class="size-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="totalPagesListPages > 1" class="flex items-center justify-between text-xs text-zinc-600">
          <span>
            {{ isVi ? `Trang ${pagesPage} / ${totalPagesListPages} (${filteredPages.length} trang)` : `Page ${pagesPage} of ${totalPagesListPages} (${filteredPages.length} pages)` }}
          </span>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium hover:bg-zinc-50 disabled:opacity-40"
              :disabled="pagesPage <= 1"
              @click="pagesPage--"
            >
              <ChevronLeft class="size-3.5" />
              <span>{{ isVi ? 'Trước' : 'Prev' }}</span>
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium hover:bg-zinc-50 disabled:opacity-40"
              :disabled="pagesPage >= totalPagesListPages"
              @click="pagesPage++"
            >
              <span>{{ isVi ? 'Sau' : 'Next' }}</span>
              <ChevronRight class="size-3.5" />
            </button>
          </div>
        </div>
      </section>

      <!-- Homepage Visibility Config Tab -->
      <section v-else-if="activeTab === 'home'" class="max-w-3xl space-y-5">
        <div class="rounded-2xl border border-zinc-200 bg-white p-6">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-4">
            <div class="flex items-start gap-3">
              <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <SlidersHorizontal class="size-5" />
              </div>
              <div>
                <h2 class="text-sm font-bold text-zinc-950">
                  {{ isVi ? 'Bật / tắt các phần hiển thị trên Trang chủ' : 'Homepage Section Visibility' }}
                </h2>
                <p class="mt-0.5 text-xs text-zinc-500">
                  {{
                    isVi
                      ? 'Chủ động bật từng khối khi sẵn sàng, để "Coming soon" hoặc ẩn hoàn toàn. Cổng đăng nhập luôn được giữ ở đầu trang.'
                      : 'Toggle each homepage section between Visible, Coming soon, or Hidden. The Sign-in / Studio gateway always stays accessible.'
                  }}
                </p>
              </div>
            </div>

            <RouterLink
              to="/"
              target="_blank"
              class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              <span>{{ isVi ? 'Xem trang chủ' : 'Open homepage' }}</span>
              <ExternalLink class="size-3.5" />
            </RouterLink>
          </div>

          <!-- Quick Presets -->
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <span class="text-[11px] font-semibold text-zinc-500">{{ isVi ? 'Mẫu nhanh:' : 'Presets:' }}</span>
            <button
              type="button"
              class="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              @click="applyHomePreset('minimal_coming_soon')"
            >
              {{ isVi ? 'Chỉ đăng nhập + Coming soon' : 'Sign-in + Coming soon' }}
            </button>
            <button
              type="button"
              class="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
              @click="applyHomePreset('full_landing')"
            >
              {{ isVi ? 'Bật toàn bộ Landing Page' : 'Enable Full Landing Page' }}
            </button>
            <button
              type="button"
              class="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
              @click="applyHomePreset('login_only')"
            >
              {{ isVi ? 'Chỉ đăng nhập (Ẩn hết)' : 'Sign-in only (Hide all)' }}
            </button>
          </div>

          <!-- 6 Section Rows -->
          <div class="mt-5 divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-zinc-50/40">
            <div
              v-for="row in homeSectionRows"
              :key="row.key"
              class="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
            >
              <div class="min-w-0 space-y-0.5">
                <p class="text-xs font-bold text-zinc-900">{{ row.title }}</p>
                <p class="text-[11px] leading-relaxed text-zinc-500">{{ row.desc }}</p>
              </div>

              <div class="inline-flex shrink-0 rounded-xl border border-zinc-200 bg-white p-0.5 text-[11px] font-semibold">
                <button
                  v-for="opt in homeStateOptions"
                  :key="opt.value"
                  type="button"
                  class="rounded-lg px-2.5 py-1 transition-colors"
                  :class="
                    homeConfigForm[row.key] === opt.value
                      ? opt.value === 'visible'
                        ? 'bg-blue-700 text-white'
                        : opt.value === 'coming_soon'
                          ? 'bg-amber-500 text-white'
                          : 'bg-zinc-800 text-white'
                      : 'text-zinc-600 hover:text-zinc-950'
                  "
                  @click="homeConfigForm[row.key] = opt.value"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>
          </div>

          <p v-if="homeConfigSaveMessage" class="mt-4 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
            {{ homeConfigSaveMessage }}
          </p>

          <div class="mt-5 flex justify-end">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              :disabled="savingHomeConfig"
              @click="handleSaveHomeConfig"
            >
              <Loader2 v-if="savingHomeConfig" class="size-3.5 animate-spin" />
              <span>{{ savingHomeConfig ? (isVi ? 'Đang lưu…' : 'Saving…') : (isVi ? 'Lưu cấu hình Trang chủ' : 'Save Homepage Config') }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Feature Flags & Maintenance Tab -->
      <section v-else-if="activeTab === 'features'" class="max-w-3xl space-y-5">
        <div class="rounded-2xl border border-zinc-200 bg-white p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-4">
            <div class="flex items-start gap-3">
              <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <Lock class="size-5" />
              </div>
              <div>
                <h2 class="text-sm font-bold text-zinc-950">
                  {{ isVi ? 'Bật / tắt tính năng toàn hệ thống & Bảo trì' : 'System Feature Flags & Maintenance Mode' }}
                </h2>
                <p class="mt-0.5 text-xs text-zinc-500">
                  {{
                    isVi
                      ? 'Khi tắt, nút tính năng của người dùng thường sẽ chuyển sang trạng thái khóa "Coming soon" và bị chặn ở Backend API.'
                      : 'Disabled features show a locked "Coming soon" badge to regular users and are blocked on backend APIs.'
                  }}
                </p>
              </div>
            </div>
          </div>

          <div class="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
            <Shield class="mt-0.5 size-4 shrink-0 text-indigo-700" />
            <span>
              {{
                isVi
                  ? 'Tài khoản SUPER_ADMIN luôn được mở khóa toàn bộ tính năng (kể cả khi bật Bảo trì) để bạn kiểm thử trực tiếp.'
                  : 'SUPER_ADMIN accounts bypass all feature locks and Maintenance Mode so you can test freely.'
              }}
            </span>
          </div>

          <!-- Quick Presets -->
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[11px] font-semibold text-zinc-500">{{ isVi ? 'Mẫu nhanh:' : 'Presets:' }}</span>
            <button
              type="button"
              class="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
              @click="applyFeaturePreset('enable_all')"
            >
              {{ isVi ? 'Bật toàn bộ tính năng' : 'Enable all features' }}
            </button>
            <button
              type="button"
              class="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              @click="applyFeaturePreset('closed_beta')"
            >
              {{ isVi ? 'Chế độ Beta đóng (Khóa Đăng ký & AI)' : 'Closed Beta (Lock Sign-up & AI)' }}
            </button>
          </div>

          <!-- Feature Groups -->
          <div class="space-y-4">
            <div
              v-for="group in featureFlagGroups"
              :key="group.id"
              class="overflow-hidden rounded-xl border border-zinc-200"
            >
              <div class="border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                {{ group.title }}
              </div>
              <div class="divide-y divide-zinc-100 bg-white">
                <label
                  v-for="item in group.items"
                  :key="item.key"
                  class="flex cursor-pointer items-center justify-between gap-4 p-4 hover:bg-zinc-50/70"
                >
                  <div class="min-w-0 space-y-0.5">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-bold text-zinc-900">{{ item.label }}</span>
                      <span
                        class="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold"
                        :class="featureFlagsForm[item.key] ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'"
                      >
                        {{ featureFlagsForm[item.key] ? (isVi ? 'Đang bật' : 'ON') : 'Coming soon' }}
                      </span>
                    </div>
                    <p class="text-[11px] leading-relaxed text-zinc-500">{{ item.desc }}</p>
                  </div>

                  <input
                    v-model="featureFlagsForm[item.key]"
                    type="checkbox"
                    class="h-4 w-4 shrink-0 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                  />
                </label>
              </div>
            </div>

            <!-- Maintenance Mode Card -->
            <div
              class="overflow-hidden rounded-xl border"
              :class="featureFlagsForm.maintenanceMode ? 'border-amber-300 bg-amber-50/50' : 'border-zinc-200 bg-white'"
            >
              <label class="flex cursor-pointer items-center justify-between gap-4 p-4">
                <div class="flex items-start gap-3">
                  <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700">
                    <Wrench class="size-4" />
                  </span>
                  <div class="space-y-0.5">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-bold text-zinc-950">
                        {{ isVi ? 'Chế độ Bảo trì toàn hệ thống (Maintenance Mode)' : 'System Maintenance Mode' }}
                      </span>
                      <span
                        class="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold"
                        :class="featureFlagsForm.maintenanceMode ? 'bg-amber-500 text-white' : 'bg-zinc-100 text-zinc-600'"
                      >
                        {{ featureFlagsForm.maintenanceMode ? 'ON' : 'OFF' }}
                      </span>
                    </div>
                    <p class="text-[11px] leading-relaxed text-zinc-600">
                      {{
                        isVi
                          ? 'Khóa toàn bộ truy cập và đăng nhập của người dùng thường. Chỉ SUPER_ADMIN vào được qua /login.'
                          : 'Blocks access and sign-in for regular users. Only SUPER_ADMIN can sign in via /login.'
                      }}
                    </p>
                  </div>
                </div>
                <input
                  v-model="featureFlagsForm.maintenanceMode"
                  type="checkbox"
                  class="h-4 w-4 shrink-0 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
              </label>

              <div class="border-t border-zinc-200/80 bg-white/80 px-4 py-3">
                <label class="grid gap-1 text-xs font-semibold text-zinc-700">
                  <span>{{ isVi ? 'Thông báo bảo trì tùy chỉnh (tối đa 280 ký tự)' : 'Custom maintenance message (max 280 chars)' }}</span>
                  <input
                    v-model="featureFlagsForm.maintenanceMessage"
                    type="text"
                    maxlength="280"
                    :placeholder="isVi ? 'VD: Hệ thống đang nâng cấp phiên bản mới, dự kiến xong sau 15 phút...' : 'e.g. Upgrading studio servers, back in 15 minutes...'"
                    class="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-normal text-zinc-900 outline-none focus:border-amber-500 focus:bg-white"
                  />
                </label>
              </div>
            </div>
          </div>

          <p v-if="featuresSaveMessage" class="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
            {{ featuresSaveMessage }}
          </p>

          <div class="flex justify-end">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
              :disabled="savingFeatures"
              @click="handleSaveFeatureFlags"
            >
              <Loader2 v-if="savingFeatures" class="size-3.5 animate-spin" />
              <span>{{ savingFeatures ? (isVi ? 'Đang lưu…' : 'Saving…') : (isVi ? 'Lưu cấu hình Tính năng' : 'Save Feature Flags') }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- AI Config Tab -->
      <section v-else class="space-y-4">
        <div class="max-w-2xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xs">
          <div class="flex items-start justify-between gap-4 border-b border-zinc-100 pb-4">
            <div class="flex items-center gap-3">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Cpu class="size-5" />
              </div>
              <div>
                <h2 class="text-sm font-bold text-zinc-950">
                  {{ isVi ? 'AI Router phân tích CV (OpenAI-compatible)' : 'AI CV Parser Router (OpenAI-compatible)' }}
                </h2>
                <p class="text-xs text-zinc-500">
                  {{ isVi ? 'Cấu hình router cục bộ (vd: http://localhost:20128/v1), API Key và chọn model cho người dùng nhập PDF/Ảnh.' : 'Configure router endpoint, API key and default Vision model for CV importing.' }}
                </p>
              </div>
            </div>

            <label class="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800">
              <input v-model="aiConfigForm.enabled" type="checkbox" class="rounded border-zinc-300 text-emerald-600" />
              <span>{{ isVi ? 'Bật AI' : 'Enabled' }}</span>
            </label>
          </div>

          <form class="mt-5 space-y-4 text-xs" @submit.prevent="handleSaveAiConfig(false)">
            <label class="grid gap-1.5 font-semibold text-zinc-700">
              <span>Router Base URL</span>
              <input
                v-model="aiConfigForm.baseUrl"
                type="text"
                placeholder="http://localhost:20128/v1"
                class="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 font-mono text-xs font-normal text-zinc-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
              <span class="text-[11px] font-normal text-zinc-500">
                {{ isVi ? 'Nhập http://localhost:20128/v1 bình thường — khi chạy trong Docker backend tự chuyển localhost sang host.docker.internal.' : 'Enter http://localhost:20128/v1 directly — Docker backend automatically maps localhost to host.docker.internal.' }}
              </span>
            </label>

            <div class="grid gap-1.5 font-semibold text-zinc-700">
              <div class="flex items-center justify-between">
                <span>API Key</span>
                <div class="flex items-center gap-2">
                  <span v-if="aiHasSavedKey" class="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                    {{ isVi ? `Đã lưu: ${aiKeyMasked}` : `Saved: ${aiKeyMasked}` }}
                  </span>
                  <button
                    v-if="aiHasSavedKey"
                    type="button"
                    class="text-[11px] font-semibold text-rose-600 hover:underline"
                    @click="handleSaveAiConfig(true)"
                  >
                    {{ isVi ? 'Xóa key' : 'Clear key' }}
                  </button>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <input
                  v-model="aiConfigForm.apiKey"
                  :type="showAiKey ? 'text' : 'password'"
                  :placeholder="aiHasSavedKey ? (isVi ? 'Để trống nếu giữ nguyên key cũ…' : 'Leave blank to keep existing key…') : 'sk-...'"
                  class="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 font-mono text-xs font-normal text-zinc-900 outline-none focus:border-emerald-600 focus:bg-white"
                />
                <button
                  type="button"
                  class="rounded-xl border border-zinc-200 bg-white p-2 text-zinc-500 hover:bg-zinc-50"
                  @click="showAiKey = !showAiKey"
                >
                  <EyeOff v-if="showAiKey" class="size-4" />
                  <Eye v-else class="size-4" />
                </button>
              </div>
              <span class="text-[11px] font-normal text-zinc-500">
                {{
                  isVi
                    ? 'API Key được mã hóa AES-256-GCM trước khi lưu vào database và không bao giờ trả nguyên bản ra trình duyệt. Khi đổi Router Base URL khác, cần nhập lại API Key.'
                    : 'API Key is encrypted with AES-256-GCM before storing in the database and never returned in plaintext. Re-enter the API Key when switching to a different Router Base URL.'
                }}
              </span>
            </div>

            <div class="space-y-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-bold text-zinc-800">{{ isVi ? 'Chọn Model mặc định' : 'Default AI Model' }}</span>
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  :disabled="testingAi"
                  @click="handleTestAiConnection"
                >
                  <Loader2 v-if="testingAi" class="size-3.5 animate-spin" />
                  <RefreshCw v-else class="size-3.5" />
                  <span>{{ testingAi ? (isVi ? 'Đang kết nối…' : 'Testing…') : (isVi ? 'Kiểm tra kết nối & Tải Models' : 'Test & Fetch Models') }}</span>
                </button>
              </div>

              <div v-if="aiTestResult" class="rounded-xl px-3 py-2 text-xs font-medium" :class="aiTestResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'">
                {{ aiTestResult.message }}
              </div>

              <div v-if="availableAiModels.length" class="grid gap-1.5">
                <span class="text-[11px] font-medium text-zinc-500">{{ isVi ? 'Chọn nhanh từ danh sách trên Router:' : 'Select from fetched router models:' }}</span>
                <select
                  v-model="aiConfigForm.model"
                  class="rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-zinc-900 outline-none focus:border-emerald-600"
                >
                  <option v-for="m in availableAiModels" :key="m" :value="m">{{ m }}</option>
                </select>
              </div>

              <label class="grid gap-1">
                <span class="text-[11px] font-medium text-zinc-500">{{ isVi ? 'Tên Model (khuyên dùng kr/claude-sonnet-4.5 hoặc kr/claude-haiku-4.5 vì có Vision):' : 'Model ID (recommend kr/claude-sonnet-4.5 or kr/claude-haiku-4.5 for Vision):' }}</span>
                <input
                  v-model="aiConfigForm.model"
                  type="text"
                  placeholder="kr/claude-sonnet-4.5"
                  class="rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-emerald-600"
                />
              </label>

              <div class="flex flex-wrap gap-1.5 pt-1">
                <button
                  v-for="quick in ['kr/claude-sonnet-4.5', 'kr/claude-haiku-4.5', 'kr/glm-5', 'kr/deepseek-3.2']"
                  :key="quick"
                  type="button"
                  class="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-colors"
                  :class="aiConfigForm.model === quick ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100'"
                  @click="aiConfigForm.model = quick"
                >
                  {{ quick }}
                </button>
              </div>
            </div>

            <p v-if="aiSaveMessage" class="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
              {{ aiSaveMessage }}
            </p>

            <div class="flex justify-end pt-1">
              <button
                type="submit"
                class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                :disabled="savingAi"
              >
                <Loader2 v-if="savingAi" class="size-3.5 animate-spin" />
                <span>{{ savingAi ? (isVi ? 'Đang lưu…' : 'Saving…') : (isVi ? 'Lưu cấu hình AI' : 'Save AI config') }}</span>
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>

    <!-- Admin Action Confirmation Modal -->
    <Teleport to="body">
      <div
        v-if="confirmAction"
        class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        @click.self="!confirming && (confirmAction = null)"
      >
        <div class="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <div class="flex items-start justify-between gap-3">
            <h3 class="text-sm font-bold text-slate-900">
              <template v-if="confirmAction.kind === 'toggleStatus'">
                {{
                  confirmAction.nextStatus === 'BANNED'
                    ? (isVi ? `Khóa tài khoản @${confirmAction.user.username}?` : `Ban @${confirmAction.user.username}?`)
                    : (isVi ? `Mở khóa tài khoản @${confirmAction.user.username}?` : `Unban @${confirmAction.user.username}?`)
                }}
              </template>
              <template v-else-if="confirmAction.kind === 'changeRole'">
                {{ isVi ? `Đổi quyền của @${confirmAction.user.username}?` : `Change role for @${confirmAction.user.username}?` }}
              </template>
              <template v-else>
                {{ isVi ? 'Xóa vĩnh viễn trang này?' : 'Permanently delete this page?' }}
              </template>
            </h3>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              :disabled="confirming"
              @click="confirmAction = null"
            >
              <X class="size-4" />
            </button>
          </div>
          <p class="mt-2 text-xs leading-relaxed text-slate-600">
            <template v-if="confirmAction.kind === 'toggleStatus'">
              {{
                confirmAction.nextStatus === 'BANNED'
                  ? (isVi ? 'Người dùng này sẽ bị đăng xuất ngay lập tức và không thể truy cập các trang quản lý.' : 'This user will be locked out immediately.')
                  : (isVi ? 'Tài khoản này sẽ có thể đăng nhập và sử dụng hệ thống trở lại.' : 'This user will regain access to their account.')
              }}
            </template>
            <template v-else-if="confirmAction.kind === 'changeRole'">
              {{
                isVi
                  ? `Quyền tài khoản sẽ đổi từ ${confirmAction.user.role} sang ${confirmAction.nextRole}.`
                  : `Role will change from ${confirmAction.user.role} to ${confirmAction.nextRole}.`
              }}
            </template>
            <template v-else>
              {{
                isVi
                  ? `Trang "${confirmAction.page.title}" (/@${confirmAction.page.ownerUsername}/${confirmAction.page.slug}) sẽ bị xóa vĩnh viễn.`
                  : `"${confirmAction.page.title}" (/@${confirmAction.page.ownerUsername}/${confirmAction.page.slug}) will be permanently deleted.`
              }}
            </template>
          </p>
          <div class="mt-4 flex justify-end gap-2">
            <button
              type="button"
              class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              :disabled="confirming"
              @click="confirmAction = null"
            >
              {{ isVi ? 'Hủy' : 'Cancel' }}
            </button>
            <button
              type="button"
              class="rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              :class="confirmAction.kind === 'toggleStatus' && confirmAction.nextStatus === 'ACTIVE' ? 'bg-blue-700 hover:bg-blue-800' : 'bg-rose-600 hover:bg-rose-700'"
              :disabled="confirming"
              @click="executeConfirmedAction"
            >
              {{ confirming ? (isVi ? 'Đang xử lý…' : 'Processing…') : (isVi ? 'Xác nhận' : 'Confirm') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
