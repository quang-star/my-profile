<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  Languages,
  LayoutDashboard,
  LayoutTemplate,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  UserCog,
  UserPlus,
} from '@lucide/vue'
import BrandLogo from '@/components/BrandLogo.vue'
import FeatureBentoSection from '@/components/home/FeatureBentoSection.vue'
import HeroStudioPreview from '@/components/home/HeroStudioPreview.vue'
import HowItWorksSection from '@/components/home/HowItWorksSection.vue'
import AccountSettingsModal from '@/components/pages/AccountSettingsModal.vue'
import AuthModal, { type AuthModalMode } from '@/components/pages/AuthModal.vue'
import TemplateThumbnail from '@/components/pages/TemplateThumbnail.vue'
import { useAuth } from '@/composables/useAuth'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { pageApi } from '@/services/pageApi'
import {
  DEFAULT_HOME_CONFIG,
  normalizeHomeConfig,
  parsePageTheme,
  type HomeConfig,
  type PublicPageResponse,
  type TemplateSummary,
} from '@/types/saas'
import { getInitials } from '@/utils/initials'

const router = useRouter()
const { isVi, locale, toggleLocale } = useI18n()
const { isAuthenticated, isSuperAdmin, user, sessionNotice, clearSessionNotice, logout } = useAuth()
const { isLocked } = useFeatureFlags()
const registrationLocked = computed(() => isLocked('registrationEnabled'))
const templatesLocked = computed(() => isLocked('publicTemplatesEnabled'))

const searchQuery = ref('')
const selectedCategory = ref<'all' | 'it-dev' | 'ats' | 'design' | 'business'>('all')
const homeConfig = ref<HomeConfig>({ ...DEFAULT_HOME_CONFIG })
const templates = ref<TemplateSummary[]>([])
const featured = ref<PublicPageResponse | null>(null)
const loadingShowcase = ref(true)

const claimedHandle = ref('')
const authInitialUsername = ref('')

const authModalOpen = ref(false)
const authModalMode = ref<AuthModalMode>('login')
const authContextHint = ref('')
const pendingAfterAuth = ref<{ templateId?: string; goWorkspace?: boolean } | null>(null)

const userMenuOpen = ref(false)
const userMenuRef = ref<HTMLElement | null>(null)
const accountModalOpen = ref(false)
let hoverCloseTimer: ReturnType<typeof setTimeout> | null = null

watchEffect(() => {
  if (typeof document !== 'undefined') {
    document.title = isVi.value
      ? 'Studio tạo CV & Portfolio chuẩn A4'
      : 'A4 CV & Portfolio Studio'
  }
})

const sanitizedHandle = computed(() =>
  claimedHandle.value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32),
)

const userAvatarUrl = computed(() => {
  const raw = user.value?.avatarUrl?.trim()
  if (!raw) return ''
  return /^(https?:\/\/|\/api\/files\/)/i.test(raw) ? raw : ''
})

const featuredAvatarUrl = computed(() => {
  const raw = featured.value?.owner.avatarUrl?.trim()
  if (!raw) return ''
  return /^(https?:\/\/|\/api\/files\/)/i.test(raw) ? raw : ''
})

const categoryOptions = [
  { id: 'all', vi: 'Tất cả', en: 'All' },
  { id: 'it-dev', vi: 'IT / Dev', en: 'IT / Dev' },
  { id: 'ats', vi: 'CV 1 trang ATS', en: '1-page ATS' },
  { id: 'design', vi: 'Design', en: 'Design' },
  { id: 'business', vi: 'Kinh doanh / Marketing', en: 'Business / Marketing' },
] as const

function templateCategory(tpl: TemplateSummary): 'it-dev' | 'ats' | 'design' | 'business' {
  const theme = parsePageTheme(tpl.themeJson)
  const hint = (theme.category || theme.previewLayout || tpl.slug || '').toLowerCase()
  if (hint.includes('ats')) return 'ats'
  if (hint.includes('design')) return 'design'
  if (hint.includes('business') || hint.includes('marketing')) return 'business'
  return 'it-dev'
}

const categoryCounts = computed(() => {
  const counts: Record<'all' | 'it-dev' | 'ats' | 'design' | 'business', number> = {
    all: templates.value.length,
    'it-dev': 0,
    ats: 0,
    design: 0,
    business: 0,
  }
  for (const tpl of templates.value) {
    counts[templateCategory(tpl)] += 1
  }
  return counts
})

const filteredTemplates = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return templates.value.filter((tpl) => {
    if (selectedCategory.value !== 'all' && templateCategory(tpl) !== selectedCategory.value) {
      return false
    }
    if (!q) return true
    return (
      tpl.title.toLowerCase().includes(q)
      || (tpl.description || '').toLowerCase().includes(q)
      || tpl.ownerUsername.toLowerCase().includes(q)
    )
  })
})

const workspacePath = computed(() => (user.value?.username ? `/@${user.value.username}/edit` : '/'))

const comingSoonItems = computed(() => {
  const cfg = homeConfig.value
  const vi = isVi.value
  const catalog: Array<{ key: keyof HomeConfig; icon: typeof Sparkles; title: string; desc: string }> = [
    {
      key: 'heroPreview',
      icon: Sparkles,
      title: vi ? 'Studio Preview tương tác' : 'Interactive Studio Preview',
      desc: vi
        ? 'Trải nghiệm thử trình soạn thảo CV, AI Copilot và chuyển song ngữ ngay tại trang chủ.'
        : 'Try the live CV editor, AI Copilot, and bilingual switcher directly on the homepage.',
    },
    {
      key: 'templates',
      icon: LayoutTemplate,
      title: vi ? 'Thư viện mẫu CV & Portfolio' : 'Public Template Gallery',
      desc: vi
        ? 'Kho mẫu IT/Dev, ATS 1 trang, Design và Kinh doanh sẵn sàng nhân bản chỉ với 1 chạm.'
        : 'Curated IT/Dev, 1-page ATS, Design, and Business templates ready to clone in one click.',
    },
    {
      key: 'featured',
      icon: Eye,
      title: vi ? 'Trang mẫu nổi bật' : 'Featured Live Portfolios',
      desc: vi
        ? 'Trưng bày các hồ sơ & CV công khai tiêu biểu được tạo từ studio.'
        : 'Spotlight showcase of live public portfolios crafted with the studio.',
    },
    {
      key: 'features',
      icon: SlidersHorizontal,
      title: vi ? 'Giới thiệu công cụ Studio' : 'Studio Feature Tour',
      desc: vi
        ? 'Tổng quan trình soạn thảo như Word, Import PDF và xuất PDF A4 giữ link.'
        : 'Walkthrough of Word-like editing, PDF import, and clickable A4 PDF exports.',
    },
    {
      key: 'howItWorks',
      icon: ArrowRight,
      title: vi ? 'Hướng dẫn 3 bước nhanh' : '3-Step Quick Guide',
      desc: vi
        ? 'Lộ trình từ bản nháp đến đường dẫn /@username hoàn chỉnh.'
        : 'Guided workflow from draft or PDF import to a published /@username link.',
    },
    {
      key: 'bottomCta',
      icon: UserPlus,
      title: vi ? 'Khối kêu gọi mở rộng' : 'Launch Callout Banner',
      desc: vi
        ? 'Khối giới thiệu mở tài khoản nhanh dành cho người mới.'
        : 'Quick onboarding callout banner for new visitors.',
    },
  ]
  return catalog.filter((item) => cfg[item.key] === 'coming_soon')
})

const hasMainContent = computed(
  () =>
    (homeConfig.value.featured === 'visible' && (loadingShowcase.value || !!featured.value))
    || homeConfig.value.features === 'visible'
    || homeConfig.value.templates === 'visible'
    || homeConfig.value.howItWorks === 'visible'
    || homeConfig.value.bottomCta === 'visible'
    || comingSoonItems.value.length > 0,
)

function openAuthModal(
  mode: AuthModalMode,
  pending: { templateId?: string; goWorkspace?: boolean } | null = null,
  contextHint = '',
  initialUsername = '',
) {
  authModalMode.value = mode
  authContextHint.value = contextHint
  authInitialUsername.value = initialUsername
  pendingAfterAuth.value = pending
  authModalOpen.value = true
}

function handleClaimLink() {
  if (isAuthenticated.value && user.value?.username) {
    void router.push(workspacePath.value)
    return
  }
  if (registrationLocked.value) return
  openAuthModal('register', { goWorkspace: true }, '', sanitizedHandle.value)
}

function handleUseTemplate(tpl: TemplateSummary) {
  if (templatesLocked.value) return
  if (isAuthenticated.value && user.value?.username) {
    void router.push(`/@${user.value.username}/edit?template=${encodeURIComponent(tpl.id)}`)
    return
  }
  openAuthModal('login', { templateId: tpl.id }, tpl.title)
}

function handleCreateScratch() {
  if (isAuthenticated.value && user.value?.username) {
    void router.push(`/@${user.value.username}/edit`)
    return
  }
  openAuthModal('register', { goWorkspace: true }, '', sanitizedHandle.value)
}

function handleAuthenticated(payload: { isNewUser: boolean }) {
  authModalOpen.value = false
  authInitialUsername.value = ''
  const pending = pendingAfterAuth.value
  pendingAfterAuth.value = null
  const basePath = user.value?.username ? `/@${user.value.username}/edit` : '/'
  if (pending?.templateId) {
    void router.push(`${basePath}?template=${encodeURIComponent(pending.templateId)}`)
  } else if (pending?.goWorkspace || payload.isNewUser) {
    void router.push(payload.isNewUser ? `${basePath}?welcome=1` : basePath)
  }
}

function clearFilters() {
  searchQuery.value = ''
  selectedCategory.value = 'all'
}

function scrollToSection(id: string) {
  if (typeof document === 'undefined') return
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth' })
  }
}

function openUserMenu() {
  if (hoverCloseTimer) {
    clearTimeout(hoverCloseTimer)
    hoverCloseTimer = null
  }
  userMenuOpen.value = true
}

function scheduleCloseUserMenu() {
  if (hoverCloseTimer) clearTimeout(hoverCloseTimer)
  hoverCloseTimer = setTimeout(() => {
    userMenuOpen.value = false
  }, 150)
}

function handleDocumentClick(event: MouseEvent) {
  if (userMenuOpen.value && userMenuRef.value && !userMenuRef.value.contains(event.target as Node)) {
    userMenuOpen.value = false
  }
}

function handleLogout() {
  userMenuOpen.value = false
  logout()
}

onMounted(async () => {
  document.addEventListener('click', handleDocumentClick)
  loadingShowcase.value = true
  try {
    try {
      const cfg = await pageApi.getPublicHomeConfig()
      homeConfig.value = normalizeHomeConfig(cfg)
    } catch {
      homeConfig.value = { ...DEFAULT_HOME_CONFIG }
    }

    const needTemplates = homeConfig.value.templates === 'visible'
    const needFeatured = homeConfig.value.featured === 'visible'

    if (needTemplates || needFeatured) {
      const [tplResult, homeResult] = await Promise.allSettled([
        needTemplates ? pageApi.getPublicTemplates() : Promise.resolve([]),
        needFeatured ? pageApi.getPublicHome() : Promise.resolve(null),
      ])
      if (tplResult.status === 'fulfilled') {
        templates.value = tplResult.value
      }
      if (homeResult.status === 'fulfilled' && homeResult.value) {
        featured.value = homeResult.value
      }
    }
  } finally {
    loadingShowcase.value = false
  }
})

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick)
  if (hoverCloseTimer) clearTimeout(hoverCloseTimer)
})
</script>

<template>
  <div class="flex min-h-screen flex-col overflow-x-hidden bg-[#faf9f6] text-zinc-900 antialiased selection:bg-blue-200 selection:text-zinc-950">
    <!-- Sticky Frosted Header -->
    <header class="sticky top-0 z-40 border-b border-stone-200/80 bg-[#faf9f6]/85 backdrop-blur-md">
      <div class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <RouterLink to="/" aria-label="Home" class="inline-flex shrink-0 items-center">
          <BrandLogo size="md" />
        </RouterLink>

        <!-- Center Navigation Links (only shown for visible sections) -->
        <nav
          v-if="homeConfig.features === 'visible' || homeConfig.templates === 'visible' || homeConfig.howItWorks === 'visible'"
          class="hidden items-center gap-6 text-xs font-semibold text-zinc-600 md:flex"
          aria-label="Primary"
        >
          <a v-if="homeConfig.features === 'visible'" href="#features" class="transition-colors hover:text-zinc-950">
            {{ isVi ? 'Tính năng' : 'Features' }}
          </a>
          <a v-if="homeConfig.templates === 'visible'" href="#templates" class="transition-colors hover:text-zinc-950">
            {{ isVi ? 'Thư viện mẫu' : 'Templates' }}
          </a>
          <a v-if="homeConfig.howItWorks === 'visible'" href="#how-it-works" class="transition-colors hover:text-zinc-950">
            {{ isVi ? 'Cách hoạt động' : 'How it works' }}
          </a>
        </nav>

        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs font-medium text-zinc-700 transition-colors hover:bg-stone-50"
            :aria-label="isVi ? 'Đổi ngôn ngữ' : 'Switch language'"
            @click="toggleLocale"
          >
            <Languages class="size-3.5 text-zinc-500" />
            <span>{{ locale.toUpperCase() }}</span>
          </button>

          <!-- Logged-in Account Dropdown (Hover + Click) -->
          <div
            v-if="isAuthenticated && user"
            ref="userMenuRef"
            class="relative"
            @mouseenter="openUserMenu"
            @mouseleave="scheduleCloseUserMenu"
          >
            <button
              type="button"
              class="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 shadow-2xs transition-colors hover:border-blue-200 hover:bg-blue-50/40"
              :aria-expanded="userMenuOpen"
              @click="userMenuOpen = !userMenuOpen"
            >
              <span class="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-700 text-[10px] font-bold text-white">
                <img v-if="userAvatarUrl" :src="userAvatarUrl" :alt="user.displayName" class="h-full w-full object-cover" />
                <span v-else>{{ getInitials(user.displayName, user.username) }}</span>
              </span>
              <span class="max-w-32 truncate font-mono">@{{ user.username }}</span>
              <ChevronDown class="size-3.5 text-zinc-400 transition-transform" :class="userMenuOpen ? 'rotate-180' : ''" />
            </button>

            <div
              v-if="userMenuOpen"
              class="absolute right-0 mt-1.5 w-60 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xl"
            >
              <div class="border-b border-stone-100 px-3 py-2">
                <p class="truncate text-xs font-bold text-zinc-950">{{ user.displayName }}</p>
                <p class="truncate text-[11px] text-zinc-500">{{ user.email }}</p>
              </div>

              <div class="py-1">
                <RouterLink
                  :to="workspacePath"
                  class="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                  @click="userMenuOpen = false"
                >
                  <LayoutDashboard class="size-3.5" />
                  <span>{{ isVi ? 'CV & Trang của tôi' : 'My CVs & Pages' }}</span>
                </RouterLink>

                <button
                  type="button"
                  class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-stone-50 hover:text-zinc-950"
                  @click="userMenuOpen = false; accountModalOpen = true"
                >
                  <UserCog class="size-3.5" />
                  <span>{{ isVi ? 'Cài đặt tài khoản & link' : 'Account & username' }}</span>
                </button>

                <RouterLink
                  v-if="isSuperAdmin"
                  to="/admin"
                  class="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-50"
                  @click="userMenuOpen = false"
                >
                  <Shield class="size-3.5" />
                  <span>{{ isVi ? 'Quản trị hệ thống' : 'Super Admin' }}</span>
                </RouterLink>
              </div>

              <div class="border-t border-stone-100 pt-1">
                <button
                  type="button"
                  class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                  @click="handleLogout"
                >
                  <LogOut class="size-3.5" />
                  <span>{{ isVi ? 'Đăng xuất' : 'Sign out' }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Guest Buttons (Open Popup Modal) -->
          <template v-else>
            <button
              type="button"
              class="inline-flex items-center rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-stone-50"
              @click="openAuthModal('login')"
            >
              {{ isVi ? 'Đăng nhập' : 'Sign in' }}
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-65"
              :class="registrationLocked ? 'border border-amber-200 bg-amber-50 text-amber-800' : 'bg-blue-700 text-white hover:bg-blue-800'"
              :disabled="registrationLocked"
              @click="openAuthModal('register')"
            >
              <Lock v-if="registrationLocked" class="size-3" />
              <span>{{ registrationLocked ? (isVi ? 'Đăng ký tạm khóa' : 'Sign up locked') : (isVi ? 'Bắt đầu miễn phí' : 'Start free') }}</span>
            </button>
          </template>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <!-- Session Notice Banner -->
      <div v-if="sessionNotice" class="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        <div
          role="alert"
          class="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <span>
            {{
              sessionNotice === 'banned'
                ? (isVi ? 'Tài khoản của bạn đã bị khóa bởi quản trị viên.' : 'Your account has been banned by an administrator.')
                : (isVi ? 'Phiên đăng nhập trước đó đã hết hạn. Vui lòng đăng nhập lại.' : 'Your previous session expired. Please sign in again.')
            }}
          </span>
          <button type="button" class="font-bold text-rose-600 hover:text-rose-900" @click="clearSessionNotice">
            ×
          </button>
        </div>
      </div>

      <!-- Interactive Studio Hero (when visible) -->
      <section
        v-if="homeConfig.heroPreview === 'visible'"
        class="relative overflow-hidden border-b border-stone-200/80 pb-16 pt-10 sm:pb-20 sm:pt-14 lg:pb-24 lg:pt-16"
      >
        <!-- Subtle architectural dot-grid + soft blue studio wash -->
        <div
          class="pointer-events-none absolute inset-0 -z-10 opacity-55"
          style="background-image: radial-gradient(#d6d3d1 1px, transparent 1px); background-size: 24px 24px;"
        />
        <div
          class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-full"
          style="background: radial-gradient(ellipse 75% 60% at 75% 15%, rgba(29, 78, 216, 0.08), transparent 65%), linear-gradient(to bottom, rgba(250, 249, 246, 0.2), #faf9f6 95%);"
        />

        <div class="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
          <!-- Hero Copy & Claim-Link Bar -->
          <div class="min-w-0 space-y-6 lg:col-span-5">
            <div class="inline-flex items-center gap-2 rounded-full border border-stone-200/90 bg-white px-3 py-1 text-[11px] font-semibold text-zinc-700 shadow-2xs">
              <span class="h-1.5 w-1.5 rounded-full bg-blue-700" />
              <span>{{ isVi ? 'Studio CV & Portfolio · Song ngữ VI / EN' : 'CV & Portfolio Studio · Bilingual VI / EN' }}</span>
            </div>

            <h1 class="text-balance text-4xl font-extrabold leading-[1.1] tracking-tight text-zinc-950 sm:text-5xl">
              <template v-if="isVi">
                Tạo CV & Portfolio
                <span class="font-['Lora',Georgia,serif] font-semibold italic text-blue-700">chuẩn studio</span>
                trong vài phút
              </template>
              <template v-else>
                Craft a
                <span class="font-['Lora',Georgia,serif] font-semibold italic text-blue-700">studio-grade</span>
                CV & portfolio in minutes
              </template>
            </h1>

            <p class="max-w-lg text-sm leading-relaxed text-zinc-600 sm:text-base">
              {{
                isVi
                  ? 'Soạn trực tiếp như tài liệu Word, nhập CV cũ từ PDF, viết lại mượt hơn với AI Copilot, xuất bản link /@username và tải PDF A4 giữ nguyên liên kết.'
                  : 'Edit effortlessly like a document, import your existing PDF, polish copy with AI Copilot, publish your /@username link, and export clickable A4 PDFs.'
              }}
            </p>

            <!-- Interactive Claim-Link Bar (Guest) / Studio Quick-Enter (Authenticated) -->
            <div class="space-y-3">
              <form
                v-if="!isAuthenticated || !user"
                class="flex flex-col gap-2 rounded-2xl border border-stone-200/90 bg-white p-1.5 shadow-sm transition-shadow focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-600/10 sm:flex-row sm:items-center"
                @submit.prevent="handleClaimLink"
              >
                <div class="flex min-w-0 flex-1 items-center gap-0.5 px-2.5 py-1.5 font-mono text-xs sm:text-sm">
                  <span class="shrink-0 text-zinc-400">/@</span>
                  <input
                    v-model="claimedHandle"
                    type="text"
                    maxlength="32"
                    autocomplete="off"
                    spellcheck="false"
                    :aria-label="isVi ? 'Tên đường dẫn cá nhân' : 'Personal handle'"
                    :placeholder="isVi ? 'ten-cua-ban' : 'your-name'"
                    class="w-full min-w-0 bg-transparent font-semibold text-zinc-950 outline-none placeholder:font-normal placeholder:text-zinc-400"
                  />
                </div>
                <button
                  type="submit"
                  :disabled="registrationLocked"
                  class="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-70 sm:text-sm"
                  :class="registrationLocked ? 'border border-amber-200 bg-amber-50 text-amber-800' : 'bg-blue-700 text-white hover:bg-blue-800'"
                >
                  <Lock v-if="registrationLocked" class="size-3.5" />
                  <span>{{ registrationLocked ? 'Coming soon' : (isVi ? 'Giữ link này' : 'Claim link') }}</span>
                  <ArrowRight v-if="!registrationLocked" class="size-3.5" />
                </button>
              </form>

              <div
                v-else
                class="flex flex-col gap-2 rounded-2xl border border-blue-200/90 bg-white p-2 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div class="flex min-w-0 items-center gap-2 px-2 py-1 font-mono text-xs text-zinc-700">
                  <span class="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                  <span class="truncate">/@<strong class="text-zinc-950">{{ user.username }}</strong></span>
                </div>
                <div class="flex shrink-0 items-center gap-1.5">
                  <RouterLink
                    :to="`/@${user.username}`"
                    target="_blank"
                    class="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-stone-100"
                  >
                    <span>{{ isVi ? 'Xem trang' : 'Live' }}</span>
                    <ExternalLink class="size-3" />
                  </RouterLink>
                  <RouterLink
                    :to="workspacePath"
                    class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
                  >
                    <span>{{ isVi ? 'Mở Studio của tôi' : 'Open my Studio' }}</span>
                    <ArrowRight class="size-3.5" />
                  </RouterLink>
                </div>
              </div>

              <div v-if="homeConfig.templates === 'visible'" class="flex flex-wrap items-center gap-3 pt-0.5">
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-stone-300 hover:bg-stone-50"
                  @click="scrollToSection('templates')"
                >
                  <span>{{ isVi ? 'Khám phá thư viện mẫu' : 'Browse template gallery' }}</span>
                  <ArrowRight class="size-3.5 text-zinc-500" />
                </button>
              </div>
            </div>

            <!-- Real Product Highlights -->
            <ul class="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-medium text-zinc-600">
              <li class="inline-flex items-center gap-1.5">
                <Check class="size-3.5 text-blue-700" />
                <span>{{ isVi ? 'Miễn phí bắt đầu' : 'Free to start' }}</span>
              </li>
              <li class="inline-flex items-center gap-1.5">
                <Check class="size-3.5 text-blue-700" />
                <span>{{ isVi ? 'AI Copilot & Import PDF' : 'AI Copilot & PDF Import' }}</span>
              </li>
              <li class="inline-flex items-center gap-1.5">
                <Check class="size-3.5 text-blue-700" />
                <span>{{ isVi ? 'Xuất PDF A4 giữ link' : 'Clickable A4 PDF' }}</span>
              </li>
            </ul>
          </div>

          <!-- Interactive Studio Preview Mockup -->
          <div class="min-w-0 lg:col-span-7">
            <HeroStudioPreview :handle="sanitizedHandle || user?.username || ''" />
          </div>
        </div>
      </section>

      <!-- Focused Studio Access Gateway (default when Hero Preview is off / coming soon) -->
      <section
        v-else
        class="relative overflow-hidden border-b border-stone-200/80 py-14 sm:py-20"
      >
        <div
          class="pointer-events-none absolute inset-0 -z-10 opacity-55"
          style="background-image: radial-gradient(#d6d3d1 1px, transparent 1px); background-size: 24px 24px;"
        />
        <div
          class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-full"
          style="background: radial-gradient(ellipse 70% 60% at 50% 0%, rgba(29, 78, 216, 0.08), transparent 65%), linear-gradient(to bottom, rgba(250, 249, 246, 0.2), #faf9f6 95%);"
        />

        <div class="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <div class="inline-flex items-center gap-2 rounded-full border border-stone-200/90 bg-white px-3.5 py-1 text-[11px] font-semibold text-zinc-700 shadow-2xs">
            <span class="h-1.5 w-1.5 rounded-full bg-blue-700" />
            <span>Studio Workspace</span>
          </div>

          <h1 class="mt-5 text-balance text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-5xl">
            <template v-if="isVi">
              Không gian tạo
              <span class="font-['Lora',Georgia,serif] font-semibold italic text-blue-700">CV & Portfolio</span>
              cá nhân
            </template>
            <template v-else>
              Your personal
              <span class="font-['Lora',Georgia,serif] font-semibold italic text-blue-700">CV & Portfolio</span>
              Studio
            </template>
          </h1>

          <p class="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-zinc-600 sm:text-base">
            {{
              isVi
                ? 'Đăng nhập để soạn CV như tài liệu Word, dùng AI Copilot, nhập CV từ PDF, quản lý các trang cá nhân và xuất PDF A4.'
                : 'Sign in to edit CVs like a document, use AI Copilot, import PDFs, manage your pages, and export clickable A4 PDFs.'
            }}
          </p>

          <!-- Guest Sign-in / Register Buttons -->
          <div v-if="!isAuthenticated || !user" class="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              class="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-800"
              @click="openAuthModal('login', { goWorkspace: true })"
            >
              <LogIn class="size-4" />
              <span>{{ isVi ? 'Đăng nhập vào Studio' : 'Sign in to Studio' }}</span>
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold shadow-2xs transition-colors disabled:cursor-not-allowed disabled:opacity-70"
              :class="registrationLocked ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-stone-200 bg-white text-zinc-800 hover:border-stone-300 hover:bg-stone-50'"
              :disabled="registrationLocked"
              @click="openAuthModal('register', { goWorkspace: true })"
            >
              <Lock v-if="registrationLocked" class="size-4 text-amber-700" />
              <UserPlus v-else class="size-4 text-blue-700" />
              <span>{{ registrationLocked ? (isVi ? 'Đăng ký tạm khóa · Coming soon' : 'Sign up locked · Coming soon') : (isVi ? 'Đăng ký tài khoản' : 'Create account') }}</span>
            </button>
          </div>

          <!-- Logged-in Studio Actions -->
          <div
            v-else
            class="mx-auto mt-7 inline-flex max-w-full flex-col items-center gap-3 rounded-2xl border border-blue-200/90 bg-white p-3 shadow-sm sm:flex-row"
          >
            <div class="flex items-center gap-2 px-2 font-mono text-xs text-zinc-700">
              <span class="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
              <span>/@<strong class="text-zinc-950">{{ user.username }}</strong></span>
            </div>
            <div class="flex flex-wrap items-center justify-center gap-2">
              <RouterLink
                :to="workspacePath"
                class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
              >
                <LayoutDashboard class="size-3.5" />
                <span>{{ isVi ? 'Mở Studio của tôi' : 'Open my Studio' }}</span>
              </RouterLink>
              <RouterLink
                :to="`/@${user.username}`"
                target="_blank"
                class="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-stone-100"
              >
                <span>{{ isVi ? 'Trang công khai' : 'Public page' }}</span>
                <ExternalLink class="size-3" />
              </RouterLink>
              <RouterLink
                v-if="isSuperAdmin"
                to="/admin?tab=home"
                class="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
              >
                <SlidersHorizontal class="size-3" />
                <span>{{ isVi ? 'Cấu hình trang chủ' : 'Homepage config' }}</span>
              </RouterLink>
            </div>
          </div>

          <ul class="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-zinc-500">
            <li class="inline-flex items-center gap-1.5">
              <Check class="size-3.5 text-blue-700" />
              <span>{{ isVi ? 'Editor kiểu Word & bảng' : 'Word-like Editor & Tables' }}</span>
            </li>
            <li class="inline-flex items-center gap-1.5">
              <Check class="size-3.5 text-blue-700" />
              <span>{{ isVi ? 'AI Copilot & Import PDF' : 'AI Copilot & PDF Import' }}</span>
            </li>
            <li class="inline-flex items-center gap-1.5">
              <Check class="size-3.5 text-blue-700" />
              <span>{{ isVi ? 'Song ngữ VI/EN & PDF A4' : 'Bilingual VI/EN & A4 PDF' }}</span>
            </li>
          </ul>
        </div>
      </section>

      <!-- Main Content Stack -->
      <div
        v-if="hasMainContent"
        class="mx-auto w-full max-w-6xl space-y-20 px-4 py-12 sm:px-6 sm:py-16"
      >
        <!-- Featured Live Portfolio Spotlight -->
        <section v-if="homeConfig.featured === 'visible' && !loadingShowcase && featured" class="space-y-4">
          <div class="overflow-hidden rounded-2xl border border-blue-200/80 bg-white shadow-xs transition-all hover:border-blue-300 hover:shadow-md">
            <!-- Mini Studio Bar -->
            <div class="flex items-center justify-between border-b border-stone-100 bg-stone-50/80 px-5 py-2.5 text-[11px]">
              <div class="flex items-center gap-2">
                <span class="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                  {{ isVi ? 'Trang mẫu nổi bật' : 'Featured Live Page' }}
                </span>
                <span class="font-mono text-zinc-500">/@{{ featured.owner.username }}</span>
              </div>
              <span class="inline-flex items-center gap-1 font-mono text-zinc-500">
                <Eye class="size-3.5 text-blue-700" />
                <span>{{ featured.page.viewCount }} {{ isVi ? 'lượt xem' : 'views' }}</span>
              </span>
            </div>

            <div class="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
              <div class="flex items-start gap-4 min-w-0">
                <div class="flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-blue-200 bg-blue-50 text-sm font-bold text-blue-800">
                  <img
                    v-if="featuredAvatarUrl"
                    :src="featuredAvatarUrl"
                    :alt="featured.owner.displayName"
                    class="h-full w-full object-cover"
                  />
                  <span v-else>{{ getInitials(featured.owner.displayName, featured.owner.username) }}</span>
                </div>

                <div class="min-w-0 space-y-1">
                  <h2 class="truncate text-lg font-bold text-zinc-950">{{ featured.page.title }}</h2>
                  <p v-if="featured.page.description" class="line-clamp-2 max-w-2xl text-xs leading-relaxed text-zinc-600 sm:text-sm">
                    {{ featured.page.description }}
                  </p>
                  <p class="text-xs font-medium text-zinc-500">
                    {{ isVi ? 'Thực hiện bởi' : 'Crafted by' }}
                    <span class="font-semibold text-zinc-800">{{ featured.owner.displayName }}</span>
                  </p>
                </div>
              </div>

              <RouterLink
                :to="`/@${featured.owner.username}`"
                target="_blank"
                class="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
              >
                <span>{{ isVi ? 'Xem trang thực tế' : 'View live page' }}</span>
                <ExternalLink class="size-3.5" />
              </RouterLink>
            </div>
          </div>
        </section>

        <!-- Feature Bento Section -->
        <FeatureBentoSection v-if="homeConfig.features === 'visible'" />

        <!-- Public Template Gallery Section -->
        <section v-if="homeConfig.templates === 'visible'" id="templates" class="scroll-mt-24 space-y-6">
          <div class="flex flex-col justify-between gap-4 border-b border-stone-200/90 pb-6 md:flex-row md:items-end">
            <div class="space-y-1.5">
              <p class="font-mono text-[11px] font-semibold uppercase tracking-widest text-blue-700">
                {{ isVi ? 'THƯ VIỆN MẪU CÔNG KHAI' : 'PUBLIC TEMPLATE GALLERY' }}
              </p>
              <h2 class="text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
                {{ isVi ? 'Chọn mẫu phù hợp, tùy biến trong 1 phút' : 'Pick a template and make it yours in a minute' }}
              </h2>
              <p class="max-w-xl text-xs leading-relaxed text-zinc-600 sm:text-sm">
                {{
                  isVi
                    ? 'Xem trước bản trực tiếp của từng mẫu, nhân bản vào không gian làm việc của bạn hoặc tự tạo mới từ trang trắng.'
                    : 'Preview live examples, clone any layout into your workspace, or start fresh from a blank A4 sheet.'
                }}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <div class="relative min-w-[200px] flex-1 sm:w-60 sm:flex-initial">
                <Search class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  v-model="searchQuery"
                  type="search"
                  :placeholder="isVi ? 'Tìm mẫu...' : 'Search templates...'"
                  class="w-full rounded-xl border border-stone-200 bg-white py-2 pl-8.5 pr-3 text-xs text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-blue-600"
                />
              </div>

              <button
                type="button"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800"
                @click="handleCreateScratch"
              >
                <Plus class="size-3.5" />
                <span>{{ isAuthenticated ? (isVi ? 'CV của tôi' : 'My CVs') : (isVi ? 'Tự tạo từ đầu' : 'Create from scratch') }}</span>
              </button>
            </div>
          </div>

          <!-- Category Filter Pills with Counts -->
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="cat in categoryOptions"
                :key="cat.id"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors"
                :class="
                  selectedCategory === cat.id
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-stone-200 bg-white text-zinc-600 hover:border-stone-300 hover:text-zinc-900'
                "
                @click="selectedCategory = cat.id"
              >
                <span>{{ isVi ? cat.vi : cat.en }}</span>
                <span
                  class="rounded-full px-1.5 py-0.2 font-mono text-[10px]"
                  :class="selectedCategory === cat.id ? 'bg-blue-100 text-blue-800' : 'bg-stone-100 text-zinc-500'"
                >
                  {{ categoryCounts[cat.id] }}
                </span>
              </button>
            </div>

            <span class="font-mono text-[11px] text-zinc-500">
              {{
                isVi
                  ? `Đang hiển thị ${filteredTemplates.length} mẫu`
                  : `Showing ${filteredTemplates.length} templates`
              }}
            </span>
          </div>

          <!-- Loading Skeleton -->
          <div v-if="loadingShowcase" class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <div
              v-for="i in 6"
              :key="i"
              class="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-4"
            >
              <div class="space-y-3">
                <div class="aspect-[16/10] w-full animate-pulse rounded-xl bg-stone-100" />
                <div class="h-4 w-2/3 animate-pulse rounded bg-stone-100" />
                <div class="h-3 w-full animate-pulse rounded bg-stone-100" />
              </div>
              <div class="mt-4 h-8 w-full animate-pulse rounded-lg bg-stone-100" />
            </div>
          </div>

          <!-- Template Cards Grid -->
          <div v-else-if="filteredTemplates.length > 0" class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <article
              v-for="tpl in filteredTemplates"
              :key="tpl.id"
              class="group flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-4 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg"
            >
              <div class="space-y-3.5">
                <TemplateThumbnail :template="tpl" />

                <div class="space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <h3 class="line-clamp-1 text-base font-bold text-zinc-950">{{ tpl.title }}</h3>
                    <span class="shrink-0 font-mono text-[11px] text-zinc-400">@{{ tpl.ownerUsername }}</span>
                  </div>
                  <p class="line-clamp-2 text-xs leading-relaxed text-zinc-600">
                    {{
                      tpl.description
                        || (isVi ? 'Bố cục chuẩn chỉnh sẵn sàng tùy biến nội dung và màu sắc theo cá nhân bạn.' : 'Clean layout ready to customize with your own content and palette.')
                    }}
                  </p>
                </div>
              </div>

              <div class="mt-4 flex items-center justify-between gap-2 border-t border-stone-100 pt-3 text-xs">
                <RouterLink
                  :to="`/@${tpl.ownerUsername}/${tpl.slug}`"
                  target="_blank"
                  class="inline-flex items-center gap-1 font-semibold text-zinc-600 transition-colors hover:text-zinc-950"
                >
                  <span>{{ isVi ? 'Xem mẫu' : 'Preview' }}</span>
                  <ExternalLink class="size-3" />
                </RouterLink>

                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-65"
                  :class="templatesLocked ? 'border border-amber-200 bg-amber-50 text-amber-800' : 'bg-blue-700 text-white hover:bg-blue-800'"
                  :disabled="templatesLocked"
                  @click="handleUseTemplate(tpl)"
                >
                  <Lock v-if="templatesLocked" class="size-3" />
                  <span>{{ templatesLocked ? 'Coming soon' : (isVi ? 'Dùng mẫu này' : 'Use template') }}</span>
                  <ArrowRight v-if="!templatesLocked" class="size-3" />
                </button>
              </div>
            </article>
          </div>

          <!-- Empty State -->
          <div
            v-else
            class="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center"
          >
            <p class="text-sm font-semibold text-zinc-800">
              {{
                searchQuery.trim() || selectedCategory !== 'all'
                  ? (isVi ? 'Không tìm thấy mẫu phù hợp với bộ lọc hiện tại.' : 'No templates match your current filters.')
                  : (isVi ? 'Chưa có mẫu công khai nào.' : 'No public templates yet.')
              }}
            </p>
            <p class="mt-1 text-xs text-zinc-500">
              {{
                isVi
                  ? 'Bạn có thể xóa bộ lọc hoặc bắt đầu tự tạo trang Portfolio / CV mới ngay bây giờ.'
                  : 'You can reset filters or create your own Portfolio / CV page from scratch right away.'
              }}
            </p>
            <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                v-if="searchQuery.trim() || selectedCategory !== 'all'"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
                @click="clearFilters"
              >
                <span>{{ isVi ? 'Xóa bộ lọc' : 'Clear filters' }}</span>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                @click="handleCreateScratch"
              >
                <Sparkles class="size-3.5" />
                <span>{{ isAuthenticated ? (isVi ? 'Mở CV của tôi' : 'Open My CVs') : (isVi ? 'Tạo trang mới' : 'Create page') }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- How It Works Section -->
        <HowItWorksSection v-if="homeConfig.howItWorks === 'visible'" />

        <!-- Bottom Conversion CTA Band -->
        <section
          v-if="homeConfig.bottomCta === 'visible'"
          class="relative overflow-hidden rounded-3xl bg-zinc-950 px-6 py-12 text-white shadow-xl sm:px-12 sm:py-16"
        >
          <div
            class="pointer-events-none absolute inset-0 opacity-80"
            style="background: radial-gradient(circle at 80% 20%, rgba(37, 99, 235, 0.35), transparent 55%), radial-gradient(circle at 15% 85%, rgba(16, 185, 129, 0.16), transparent 50%);"
          />

          <div class="relative flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div class="max-w-xl space-y-3">
              <p class="font-mono text-[11px] font-semibold uppercase tracking-widest text-blue-300">
                STUDIO
              </p>
              <h2 class="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                {{ isVi ? 'Sẵn sàng nâng cấp CV & trang cá nhân của bạn?' : 'Ready to upgrade your CV & personal site?' }}
              </h2>
              <p class="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                {{
                  isVi
                    ? 'Tạo trang miễn phí trong vài phút, giữ link /@username riêng và xuất PDF A4 chuyên nghiệp bất cứ lúc nào.'
                    : 'Start free in minutes, claim your /@username link, and export sharp A4 PDFs whenever you apply.'
                }}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-3">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl bg-white px-5 py-3 text-xs font-bold text-zinc-950 transition-colors hover:bg-blue-50 sm:text-sm"
                @click="handleCreateScratch"
              >
                <span>{{ isAuthenticated ? (isVi ? 'Mở Studio của tôi' : 'Open my Studio') : (isVi ? 'Bắt đầu miễn phí' : 'Start for free') }}</span>
                <ArrowRight class="size-4" />
              </button>
              <button
                v-if="homeConfig.templates === 'visible'"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/15 sm:text-sm"
                @click="scrollToSection('templates')"
              >
                <span>{{ isVi ? 'Xem thư viện mẫu' : 'Browse templates' }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Curated Coming Soon Section (for sections toggled to coming_soon by Admin) -->
        <section v-if="comingSoonItems.length > 0" class="space-y-5">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div class="space-y-1">
              <p class="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-widest text-amber-700">
                <Clock class="size-3.5" />
                <span>{{ isVi ? 'SẮP RA MẮT' : 'COMING SOON' }}</span>
              </p>
              <h2 class="text-xl font-extrabold tracking-tight text-zinc-950 sm:text-2xl">
                {{ isVi ? 'Các khu vực đang hoàn thiện trên trang chủ' : 'Sections rolling out soon' }}
              </h2>
            </div>

            <RouterLink
              v-if="isSuperAdmin"
              to="/admin?tab=home"
              class="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
            >
              <SlidersHorizontal class="size-3.5" />
              <span>{{ isVi ? 'Bật / tắt trong Admin' : 'Manage in Admin' }}</span>
            </RouterLink>
          </div>

          <div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <article
              v-for="item in comingSoonItems"
              :key="item.key"
              class="flex flex-col justify-between rounded-2xl border border-dashed border-stone-300/90 bg-white/80 p-5"
            >
              <div>
                <div class="flex items-center justify-between gap-2">
                  <span class="flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-zinc-500">
                    <component :is="item.icon" class="size-4" />
                  </span>
                  <span class="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    Coming soon
                  </span>
                </div>

                <h3 class="mt-3.5 text-sm font-bold text-zinc-900">{{ item.title }}</h3>
                <p class="mt-1 text-xs leading-relaxed text-zinc-500">{{ item.desc }}</p>
              </div>
            </article>
          </div>
        </section>
      </div>
    </main>

    <!-- Studio Footer -->
    <footer class="border-t border-stone-200/90 bg-white/80">
      <div class="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
        <div class="space-y-1.5">
          <RouterLink to="/" aria-label="Home" class="inline-flex items-center">
            <BrandLogo size="sm" />
          </RouterLink>
          <p class="text-xs text-zinc-500">
            {{
              isVi
                ? 'Trình tạo Portfolio & CV song ngữ chuẩn A4 có AI Copilot.'
                : 'Bilingual A4 CV & Portfolio Studio with AI Copilot.'
            }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-zinc-600">
          <a v-if="homeConfig.features === 'visible'" href="#features" class="transition-colors hover:text-zinc-950">
            {{ isVi ? 'Tính năng' : 'Features' }}
          </a>
          <a v-if="homeConfig.templates === 'visible'" href="#templates" class="transition-colors hover:text-zinc-950">
            {{ isVi ? 'Thư viện mẫu' : 'Templates' }}
          </a>
          <a v-if="homeConfig.howItWorks === 'visible'" href="#how-it-works" class="transition-colors hover:text-zinc-950">
            {{ isVi ? 'Cách hoạt động' : 'How it works' }}
          </a>
          <RouterLink
            v-if="isAuthenticated && user"
            :to="workspacePath"
            class="font-semibold text-blue-700 hover:underline"
          >
            {{ isVi ? 'Studio của tôi' : 'My Studio' }}
          </RouterLink>
          <button
            v-else
            type="button"
            class="font-semibold text-blue-700 hover:underline"
            @click="openAuthModal('login')"
          >
            {{ isVi ? 'Đăng nhập' : 'Sign in' }}
          </button>
          <button
            type="button"
            class="font-mono text-zinc-500 transition-colors hover:text-zinc-950"
            @click="toggleLocale"
          >
            {{ locale.toUpperCase() }}
          </button>
          <span class="text-zinc-400">© 2026</span>
        </div>
      </div>
    </footer>

    <!-- Auth Popup Modal (Login / Register / Forgot Password) -->
    <AuthModal
      :open="authModalOpen"
      :initial-mode="authModalMode"
      :context-hint="authContextHint"
      :initial-username="authInitialUsername"
      @close="authModalOpen = false; authContextHint = ''; authInitialUsername = ''; pendingAfterAuth = null"
      @authenticated="handleAuthenticated"
    />

    <!-- Account Settings Modal (accessible directly from header dropdown) -->
    <AccountSettingsModal
      :open="accountModalOpen"
      @close="accountModalOpen = false"
    />
  </div>
</template>
