<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  Check, Copy, ExternalLink, Eye, FolderOpen, Languages, Link2, Lock, LogOut, Pencil, Plus, Settings2, Shield, Trash2, UserCog, X,
} from '@lucide/vue'
import AccountSettingsModal from '@/components/pages/AccountSettingsModal.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import CreatePageModal from '@/components/pages/CreatePageModal.vue'
import MediaLibraryModal from '@/components/pages/MediaLibraryModal.vue'
import PageSettingsModal from '@/components/pages/PageSettingsModal.vue'
import { useAuth } from '@/composables/useAuth'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { pageApi } from '@/services/pageApi'
import type { PageSummary, UserProfile } from '@/types/saas'
import { formatApiError } from '@/utils/apiErrors'

const route = useRoute()
const router = useRouter()
const { isVi, locale, toggleLocale } = useI18n()
const { user, isSuperAdmin, refreshMe, logout } = useAuth()

const pages = ref<PageSummary[]>([])
const loading = ref(true)
const errorText = ref('')
const copiedId = ref<string | null>(null)
const copiedHandle = ref(false)
const duplicatingId = ref<string | null>(null)
const welcomeHandled = ref(false)

const createOpen = ref(false)
const createTemplateId = ref('')
const accountOpen = ref(false)
const accountFocusUsername = ref(false)
const mediaOpen = ref(false)
const settingsPage = ref<PageSummary | null>(null)
const deleteTarget = ref<PageSummary | null>(null)
const deleting = ref(false)
const deleteDialogOpen = computed(() => !!deleteTarget.value)

useModalEffects(deleteDialogOpen, () => {
  if (!deleting.value) deleteTarget.value = null
})

const reachedPageLimit = computed(() => {
  if (!user.value || isSuperAdmin.value || user.value.maxPages < 0) return false
  return pages.value.length >= user.value.maxPages
})

const primaryPage = computed(() => pages.value.find((p) => p.isPrimary) ?? null)
const originUrl = computed(() => (typeof window !== 'undefined' ? window.location.origin : ''))
const personalLinkUrl = computed(() => (user.value?.username ? `${originUrl.value}/@${user.value.username}` : ''))

function openAccountSettings(focusUsername = false) {
  accountFocusUsername.value = focusUsername
  accountOpen.value = true
}

async function copyPersonalLink() {
  if (!personalLinkUrl.value) return
  try {
    await navigator.clipboard.writeText(personalLinkUrl.value)
    copiedHandle.value = true
    setTimeout(() => { copiedHandle.value = false }, 1800)
  } catch {
    errorText.value = isVi.value ? 'Không thể sao chép link.' : 'Could not copy link.'
  }
}

const safeAvatarUrl = computed(() => {
  const raw = user.value?.avatarUrl?.trim()
  if (!raw) return ''
  return /^(https?:\/\/|\/api\/files\/)/i.test(raw) ? raw : ''
})

const storageUsedMb = computed(() => ((user.value?.usedStorageBytes ?? 0) / (1024 * 1024)).toFixed(2))
const storageMaxMb = computed(() =>
  !user.value || user.value.maxStorageBytes < 0
    ? '∞'
    : (user.value.maxStorageBytes / (1024 * 1024)).toFixed(0),
)

async function loadDashboard() {
  loading.value = true
  errorText.value = ''
  try {
    const [list] = await Promise.all([pageApi.getMyPages(), refreshMe()])
    pages.value = list

    if (!welcomeHandled.value) {
      welcomeHandled.value = true
      const isWelcome = route.query.welcome === '1'
      const requestedTemplate = typeof route.query.template === 'string' ? route.query.template.trim() : ''
      if (requestedTemplate && reachedPageLimit.value) {
        errorText.value = isVi.value
          ? 'Bạn đã đạt giới hạn số bản trang tối đa nên không thể tạo thêm từ mẫu này.'
          : 'You have reached your maximum page limit and cannot create another page from this template.'
      } else if (requestedTemplate && !reachedPageLimit.value) {
        createTemplateId.value = requestedTemplate
        createOpen.value = true
      } else if ((isWelcome || list.length === 0) && !reachedPageLimit.value) {
        createOpen.value = true
      }
      if (isWelcome || requestedTemplate) {
        const cleanPath = user.value?.username ? `/@${user.value.username}/edit` : '/'
        void router.replace({ path: cleanPath, query: {} })
      }
    }
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể tải danh sách trang.', 'Failed to load pages')
  } finally {
    loading.value = false
  }
}

async function handleAccountUpdated(updated: UserProfile) {
  await loadDashboard()
  if (updated.username && updated.username.toLowerCase() !== String(route.params.username || '').toLowerCase()) {
    await router.replace(`/@${updated.username}/edit`)
  }
}

onMounted(() => {
  void loadDashboard()
})

function publicPathFor(page: PageSummary): string {
  const handle = user.value?.username || ''
  return page.isPrimary && page.visibility === 'PUBLIC' ? `/@${handle}` : `/@${handle}/${page.slug}`
}

function editorPathFor(page: PageSummary): string {
  const handle = user.value?.username || ''
  return handle ? `/@${handle}/${page.slug}/edit` : `/editor/${page.id}`
}

async function onPageCreated(createdPage: PageSummary) {
  createOpen.value = false
  await router.push(editorPathFor(createdPage))
}

async function copyPublicLink(page: PageSummary) {
  const path = publicPathFor(page)
  const fullUrl = `${window.location.origin}${path}`
  try {
    await navigator.clipboard.writeText(fullUrl)
    copiedId.value = page.id
    setTimeout(() => {
      if (copiedId.value === page.id) copiedId.value = null
    }, 1800)
  } catch {
    errorText.value = isVi.value ? 'Không thể sao chép link.' : 'Could not copy link.'
  }
}

async function handleDuplicate(page: PageSummary) {
  if (reachedPageLimit.value || duplicatingId.value) return
  duplicatingId.value = page.id
  errorText.value = ''
  try {
    await pageApi.duplicatePage(page.id)
    await loadDashboard()
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể nhân bản trang.', 'Duplicate failed')
  } finally {
    duplicatingId.value = null
  }
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return
  deleting.value = true
  errorText.value = ''
  try {
    await pageApi.deletePage(deleteTarget.value.id)
    deleteTarget.value = null
    await loadDashboard()
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể xóa trang.', 'Delete failed')
  } finally {
    deleting.value = false
  }
}

function handleLogout() {
  logout()
  void router.push('/')
}

function visibilityLabel(vis: string) {
  if (vis === 'PUBLIC') return isVi.value ? 'Công khai' : 'Public'
  if (vis === 'UNLISTED') return isVi.value ? 'Ẩn link' : 'Unlisted'
  return isVi.value ? 'Bản nháp' : 'Draft'
}

function visibilityClass(vis: string) {
  if (vis === 'PUBLIC') return 'bg-blue-50 text-blue-700 border-blue-200'
  if (vis === 'UNLISTED') return 'bg-sky-50 text-sky-700 border-sky-200'
  return 'bg-zinc-100 text-zinc-600 border-zinc-200'
}
</script>

<template>
  <div class="min-h-screen bg-[#f6f4ef] text-zinc-900">
    <header class="border-b border-zinc-200 bg-white">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <div class="flex flex-wrap items-center gap-3">
          <RouterLink to="/" aria-label="Home" class="inline-flex items-center">
            <BrandLogo size="sm" />
          </RouterLink>
          <span class="text-zinc-300">/</span>
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm font-semibold text-zinc-900">{{ user?.displayName }}</span>
            <button
              v-if="user?.username"
              type="button"
              class="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-xs text-zinc-700 hover:bg-blue-50 hover:text-blue-700"
              :title="isVi ? 'Nhấn để đổi username' : 'Click to edit username'"
              @click="openAccountSettings(true)"
            >
              /@{{ user.username }}
            </button>
            <span
              v-if="primaryPage && primaryPage.visibility === 'DRAFT'"
              class="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
              :title="isVi ? 'Trang chính đang ở chế độ Bản nháp. Xuất bản để mọi người xem tại /@username.' : 'Your primary page is a Draft. Publish it to make /@username public.'"
            >
              <Lock class="size-3" />
              <span>{{ isVi ? 'Bản nháp (Chỉ mình bạn xem được)' : 'Draft (Only you can view it)' }}</span>
            </span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <RouterLink
            v-if="isSuperAdmin"
            to="/admin"
            class="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Shield class="size-3.5" />
            <span>{{ isVi ? 'Quản trị hệ thống' : 'Super Admin' }}</span>
          </RouterLink>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="reachedPageLimit"
            :title="reachedPageLimit ? (isVi ? 'Đã đạt giới hạn số bản tối đa' : 'Page quota reached') : undefined"
            @click="createOpen = true"
          >
            <Plus class="size-3.5" />
            <span>{{ isVi ? 'Tạo bản mới' : 'New page' }}</span>
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            @click="openAccountSettings(false)"
          >
            <img
              v-if="safeAvatarUrl"
              :src="safeAvatarUrl"
              :alt="user?.displayName || user?.username"
              class="size-4 rounded-full object-cover"
            />
            <UserCog v-else class="size-3.5 text-zinc-600" />
            <span>{{ isVi ? 'Tài khoản' : 'Account' }}</span>
          </button>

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
      <!-- Personal Handle & Link Card -->
      <div
        v-if="user?.username"
        class="flex flex-col justify-between gap-3 rounded-2xl border border-blue-200/80 bg-white px-5 py-4 shadow-2xs sm:flex-row sm:items-center"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Link2 class="size-4" />
          </div>
          <div class="min-w-0">
            <p class="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {{ isVi ? 'Đường link cá nhân (Username)' : 'Your personal link (Username)' }}
            </p>
            <p class="truncate font-mono text-sm font-bold text-zinc-900">
              {{ personalLinkUrl }}
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"
            @click="copyPersonalLink"
          >
            <Check v-if="copiedHandle" class="size-3.5 text-blue-600" />
            <Copy v-else class="size-3.5" />
            <span>{{ copiedHandle ? (isVi ? 'Đã chép' : 'Copied') : (isVi ? 'Sao chép' : 'Copy') }}</span>
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100"
            @click="openAccountSettings(true)"
          >
            <Pencil class="size-3.5" />
            <span>{{ isVi ? 'Đổi username / link' : 'Edit username' }}</span>
          </button>

          <RouterLink
            :to="`/@${user.username}`"
            target="_blank"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100"
          >
            <span>{{ isVi ? 'Mở trang' : 'Open' }}</span>
            <ExternalLink class="size-3" />
          </RouterLink>
        </div>
      </div>

      <!-- Quota Status Bar -->
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-200 bg-white px-5 py-3.5 text-xs">
        <div class="flex flex-wrap items-center gap-4">
          <span
            v-if="isSuperAdmin"
            class="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 font-semibold text-indigo-700"
          >
            <Shield class="size-3.5" />
            SUPER ADMIN · {{ isVi ? 'Không giới hạn' : 'Unlimited' }}
          </span>
          <template v-else-if="user">
            <div class="flex items-center gap-2">
              <span class="text-zinc-500">{{ isVi ? 'Số bản trang:' : 'Pages:' }}</span>
              <span class="font-mono font-bold text-zinc-900">
                {{ pages.length }} / {{ user.maxPages < 0 ? '∞' : user.maxPages }}
              </span>
            </div>
            <span class="h-3 w-px bg-zinc-200" />
            <div class="flex items-center gap-2">
              <span class="text-zinc-500">{{ isVi ? 'Dung lượng:' : 'Storage:' }}</span>
              <span class="font-mono font-bold text-zinc-900">
                {{ storageUsedMb }} / {{ storageMaxMb }} MB
              </span>
            </div>
          </template>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <p v-if="reachedPageLimit" class="text-xs font-medium text-amber-700">
            {{ isVi ? 'Bạn đã dùng hết số bản trang cho phép.' : 'You have reached your maximum page limit.' }}
          </p>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100"
            @click="mediaOpen = true"
          >
            <FolderOpen class="size-3.5 text-blue-700" />
            <span>{{ isVi ? 'Kho tệp & Dung lượng' : 'Media library' }}</span>
          </button>
        </div>
      </div>

      <p v-if="errorText" role="alert" class="rounded-2xl bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
        {{ errorText }}
      </p>

      <div v-if="loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="i in 3" :key="i" class="h-48 animate-pulse rounded-2xl border border-zinc-200 bg-white p-5" />
      </div>

      <div
        v-else-if="pages.length === 0"
        class="rounded-3xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center"
      >
        <p class="text-sm font-semibold text-zinc-800">
          {{ isVi ? 'Bạn chưa có bản trang nào.' : 'You do not have any pages yet.' }}
        </p>
        <p class="mt-1 text-xs text-zinc-500">
          {{ isVi ? 'Tạo bản đầu tiên bằng khởi tạo nhanh, thư viện mẫu hoặc trang trống.' : 'Create your first page with guided quick-start, a template, or blank.' }}
        </p>
        <button
          type="button"
          class="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          @click="createOpen = true"
        >
          <Plus class="size-4" />
          <span>{{ isVi ? 'Tạo bản mới' : 'Create page' }}</span>
        </button>
      </div>

      <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="page in pages"
          :key="page.id"
          class="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-md"
        >
          <div class="space-y-3">
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase"
                :class="visibilityClass(page.visibility)"
              >
                {{ visibilityLabel(page.visibility) }}
              </span>
              <span
                v-if="page.isPrimary"
                class="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700"
              >
                {{ isVi ? 'Trang chính' : 'Primary' }}
              </span>
              <span
                v-if="page.isTemplate"
                class="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700"
              >
                Template
              </span>
              <span
                v-if="page.isHomeFeatured"
                class="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800"
              >
                {{ isVi ? 'Trang chủ /' : 'Home /' }}
              </span>
            </div>

            <div>
              <h2 class="line-clamp-1 text-base font-bold text-zinc-950">{{ page.title }}</h2>
              <p v-if="page.description" class="mt-0.5 line-clamp-2 text-xs text-zinc-500">{{ page.description }}</p>
            </div>

            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2 rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-1.5 text-[11px]">
                <span class="truncate font-mono text-zinc-600">{{ publicPathFor(page) }}</span>
                <div class="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-zinc-700 hover:bg-zinc-200/70"
                    :title="isVi ? 'Sao chép link' : 'Copy link'"
                    @click="copyPublicLink(page)"
                  >
                    <Check v-if="copiedId === page.id" class="size-3 text-blue-600" />
                    <Copy v-else class="size-3" />
                    <span v-if="copiedId === page.id" class="text-blue-700">{{ isVi ? 'Đã chép' : 'Copied' }}</span>
                  </button>
                  <RouterLink
                    :to="publicPathFor(page)"
                    target="_blank"
                    class="rounded-md p-1 text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-950"
                    :title="isVi ? 'Xem trang' : 'View page'"
                  >
                    <ExternalLink class="size-3" />
                  </RouterLink>
                </div>
              </div>
              <p
                v-if="page.visibility === 'DRAFT'"
                class="flex items-center gap-1 px-1 text-[11px] font-medium text-amber-700"
              >
                <Lock class="size-3 shrink-0" />
                <span>{{ isVi ? 'Bản nháp (Chỉ mình bạn xem được)' : 'Draft (Only you can view it)' }}</span>
              </p>
            </div>

            <div class="flex items-center gap-4 text-[11px] text-zinc-500">
              <span class="inline-flex items-center gap-1">
                <Eye class="size-3.5" /> {{ page.viewCount }} {{ isVi ? 'lượt xem' : 'views' }}
              </span>
            </div>
          </div>

          <div class="mt-4 flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-3.5 text-xs">
            <RouterLink
              :to="editorPathFor(page)"
              class="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 font-semibold text-white hover:bg-zinc-800"
            >
              <Pencil class="size-3" />
              <span>{{ isVi ? 'Chỉnh sửa' : 'Edit' }}</span>
            </RouterLink>

            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="reachedPageLimit || duplicatingId === page.id"
              :title="reachedPageLimit ? (isVi ? 'Đã đạt giới hạn số bản tối đa' : 'Page quota reached') : (isVi ? 'Nhân bản' : 'Duplicate')"
              @click="handleDuplicate(page)"
            >
              <Copy class="size-3" />
              <span>{{ isVi ? 'Nhân bản' : 'Duplicate' }}</span>
            </button>

            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50"
              :title="isVi ? 'Cài đặt trang & đổi link (slug)' : 'Page settings & URL slug'"
              @click="settingsPage = page"
            >
              <Settings2 class="size-3" />
              <span>{{ isVi ? 'Cài đặt' : 'Settings' }}</span>
            </button>

            <button
              type="button"
              class="ml-auto inline-flex items-center rounded-lg border border-rose-200 px-2 py-1.5 text-rose-600 hover:bg-rose-50"
              :title="isVi ? 'Xóa bản' : 'Delete page'"
              @click="deleteTarget = page"
            >
              <Trash2 class="size-3" />
            </button>
          </div>
        </article>
      </div>
    </main>

    <CreatePageModal
      :open="createOpen"
      :existing-count="pages.length"
      :initial-template-id="createTemplateId"
      @close="createOpen = false; createTemplateId = ''"
      @created="onPageCreated"
    />

    <AccountSettingsModal
      :open="accountOpen"
      :focus-username="accountFocusUsername"
      @close="accountOpen = false; accountFocusUsername = false"
      @updated="handleAccountUpdated"
    />

    <MediaLibraryModal
      :open="mediaOpen"
      accept="all"
      mode="manage"
      @close="mediaOpen = false; refreshMe()"
      @select="mediaOpen = false; refreshMe()"
    />

    <PageSettingsModal
      :open="!!settingsPage"
      :page="settingsPage"
      @close="settingsPage = null"
      @updated="loadDashboard()"
    />

    <Teleport to="body">
      <div
        v-if="deleteTarget"
        class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        :aria-label="isVi ? 'Xác nhận xóa trang' : 'Confirm delete page'"
        @click.self="!deleting && (deleteTarget = null)"
      >
        <div class="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <div class="flex items-start justify-between gap-3">
            <h3 class="text-sm font-bold text-slate-900">
              {{ isVi ? 'Xóa bản trang này?' : 'Delete this page?' }}
            </h3>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              :disabled="deleting"
              @click="deleteTarget = null"
            >
              <X class="size-4" />
            </button>
          </div>
          <p class="mt-2 text-xs leading-relaxed text-slate-600">
            {{
              isVi
                ? `Bản "${deleteTarget.title}" cùng toàn bộ khối nội dung sẽ bị xóa vĩnh viễn.`
                : `"${deleteTarget.title}" and all its blocks will be permanently deleted.`
            }}
          </p>
          <div class="mt-4 flex justify-end gap-2">
            <button
              type="button"
              class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              :disabled="deleting"
              @click="deleteTarget = null"
            >
              {{ isVi ? 'Hủy' : 'Cancel' }}
            </button>
            <button
              type="button"
              class="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              :disabled="deleting"
              @click="confirmDelete"
            >
              {{ deleting ? (isVi ? 'Đang xóa…' : 'Deleting…') : (isVi ? 'Xóa vĩnh viễn' : 'Delete') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
