<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { FileDown, Languages, LayoutDashboard, Loader2, Menu, Pencil, X } from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useI18n } from '@/composables/useI18n'
import { useNodes } from '@/composables/useNodes'
import { parsePageTheme, type PageOwner, type PageSummary } from '@/types/saas'
import { exportElementToPdf } from '@/utils/pdfExporter'

const props = withDefaults(
  defineProps<{
    page?: PageSummary | null
    owner?: PageOwner | null
    canEdit?: boolean
  }>(),
  {
    page: null,
    owner: null,
    canEdit: false,
  },
)

const { locale, toggleLocale, isVi } = useI18n()
const { user } = useAuth()
const { nodesTree } = useNodes()
const mobileOpen = ref(false)
const activeSection = ref('')
const exportingPdf = ref(false)

const workspacePath = computed(() => (user.value?.username ? `/@${user.value.username}/edit` : '/'))
const editPagePath = computed(() => {
  if (!props.page) return workspacePath.value
  const ownerHandle = props.owner?.username || user.value?.username
  if (ownerHandle && user.value?.username && ownerHandle.toLowerCase() === user.value.username.toLowerCase()) {
    return `/@${user.value.username}/${props.page.slug}/edit`
  }
  return `/editor/${props.page.id}`
})

const navLinks = computed(() =>
  nodesTree.value
    .filter((node) => node.tag === 'section' && typeof node.attrs?.anchor === 'string' && node.attrs.anchor.trim() !== '')
    .map((node) => {
      const id = node.attrs.anchor!.trim()
      const navLabel = typeof node.attrs.navLabel === 'string' ? node.attrs.navLabel.trim() : ''
      const canvasLabel = typeof node.attrs.canvasLabel === 'string' ? node.attrs.canvasLabel.trim() : ''
      const label = navLabel || canvasLabel || id
      return { id, href: `#${id}`, label }
    }),
)

const showLanguageToggle = computed(() => {
  const mode = parsePageTheme(props.page?.themeJson).languageMode
  return mode !== 'vi' && mode !== 'en'
})

const brandLabel = computed(() => {
  if (props.owner?.username) return `@${props.owner.username}`
  return 'Studio'
})

const safeCvPdfUrl = computed(() => {
  const raw = props.page?.cvPdfUrl?.trim()
  if (!raw) return null
  return /^(https?:\/\/|\/api\/files\/)/i.test(raw) ? raw : null
})

let observer: IntersectionObserver | null = null

async function refreshObserver() {
  observer?.disconnect()
  observer = null
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return

  await nextTick()
  const ids = navLinks.value.map((link) => link.id)
  if (!ids.length) {
    activeSection.value = ''
    return
  }
  if (!ids.includes(activeSection.value)) {
    activeSection.value = ids[0]
  }

  const elements = ids
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => el !== null)

  if (!elements.length) return

  observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)

      if (visible[0]?.target.id) {
        activeSection.value = visible[0].target.id
      }
    },
    {
      rootMargin: '-25% 0px -55% 0px',
      threshold: [0.1, 0.25, 0.5],
    },
  )

  elements.forEach((el) => observer?.observe(el))
}

onMounted(() => {
  void refreshObserver()
})

watch(
  () => navLinks.value.map((link) => link.id).join('|'),
  () => {
    void refreshObserver()
  },
)

onUnmounted(() => {
  observer?.disconnect()
})

function closeMobile() {
  mobileOpen.value = false
}

function handleNavClick(id: string) {
  activeSection.value = id
  closeMobile()
}

async function handleDownloadPdf() {
  closeMobile()
  if (exportingPdf.value) return
  const target = (document.querySelector('.cv-doc-sheet') || document.querySelector('.cv-themed-canvas')) as HTMLElement | null
  if (!target) return
  exportingPdf.value = true
  try {
    const computedBg = getComputedStyle(target).backgroundColor
    const bg = !computedBg || computedBg === 'rgba(0, 0, 0, 0)' || computedBg === 'transparent'
      ? '#ffffff'
      : computedBg
    await exportElementToPdf({
      element: target,
      fileName: `${props.page?.slug || 'profile'}.pdf`,
      backgroundColor: bg,
    })
  } finally {
    exportingPdf.value = false
  }
}
</script>

<template>
  <header class="no-print sticky top-0 z-40 rounded-2xl border border-zinc-200 bg-white/95 backdrop-blur-sm">
    <div class="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
      <a
        :href="navLinks[0]?.href || '#'"
        class="truncate font-mono text-sm font-semibold tracking-tight text-zinc-900 transition-colors hover:text-blue-700"
        @click="activeSection = navLinks[0]?.id || ''"
      >
        {{ brandLabel }}
      </a>

      <nav class="hidden items-center gap-4 md:flex" aria-label="Primary">
        <a
          v-for="link in navLinks"
          :key="link.href"
          :href="link.href"
          class="text-xs font-medium transition-colors"
          :class="
            activeSection === link.id
              ? 'text-blue-700 font-semibold'
              : 'text-zinc-600 hover:text-zinc-900'
          "
          @click="activeSection = link.id"
        >
          {{ link.label }}
        </a>
      </nav>

      <div class="flex items-center gap-1.5">
        <button
          v-if="showLanguageToggle"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 font-mono text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100"
          :aria-label="isVi ? 'Switch to English' : 'Chuyển sang tiếng Việt'"
          @click="toggleLocale"
        >
          <Languages class="size-3.5 text-zinc-500" />
          <span>{{ locale.toUpperCase() }}</span>
        </button>

        <a
          v-if="safeCvPdfUrl"
          :href="safeCvPdfUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="hidden items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 sm:inline-flex"
        >
          <FileDown class="size-3.5" />
          <span>{{ isVi ? 'Tải CV (PDF)' : 'Download CV' }}</span>
        </a>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-zinc-900 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          :disabled="exportingPdf"
          @click="handleDownloadPdf"
        >
          <Loader2 v-if="exportingPdf" class="size-3.5 animate-spin" />
          <FileDown v-else class="size-3.5" />
          <span class="hidden sm:inline">{{ exportingPdf ? (isVi ? 'Đang xuất…' : 'Exporting…') : (isVi ? 'Tải PDF' : 'Download PDF') }}</span>
        </button>

        <RouterLink
          v-if="canEdit && page"
          :to="editPagePath"
          class="hidden items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 sm:inline-flex"
        >
          <Pencil class="size-3.5" />
          <span>{{ isVi ? 'Sửa trang này' : 'Edit page' }}</span>
        </RouterLink>

        <RouterLink
          v-if="canEdit"
          :to="workspacePath"
          class="hidden items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 lg:inline-flex"
        >
          <LayoutDashboard class="size-3.5" />
          <span>{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
        </RouterLink>

        <button
          type="button"
          class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 md:hidden"
          :aria-label="mobileOpen ? 'Close menu' : 'Open menu'"
          @click="mobileOpen = !mobileOpen"
        >
          <X v-if="mobileOpen" class="size-4" />
          <Menu v-else class="size-4" />
        </button>
      </div>
    </div>

    <div
      v-if="mobileOpen"
      class="border-t border-zinc-200 bg-white px-4 py-3 md:hidden"
    >
      <nav class="flex flex-col gap-1">
        <a
          v-for="link in navLinks"
          :key="link.href"
          :href="link.href"
          class="rounded-lg px-3 py-2 text-xs transition-colors"
          :class="
            activeSection === link.id
              ? 'bg-zinc-100 font-semibold text-zinc-900'
              : 'font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
          "
          @click="handleNavClick(link.id)"
        >
          {{ link.label }}
        </a>

        <a
          v-if="safeCvPdfUrl"
          :href="safeCvPdfUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="mt-1 inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800"
          @click="closeMobile"
        >
          <FileDown class="size-3.5" />
          <span>{{ isVi ? 'Tải CV (PDF)' : 'Download CV' }}</span>
        </a>

        <button
          type="button"
          class="mt-1 inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          :disabled="exportingPdf"
          @click="handleDownloadPdf"
        >
          <Loader2 v-if="exportingPdf" class="size-3.5 animate-spin" />
          <FileDown v-else class="size-3.5" />
          <span>{{ exportingPdf ? (isVi ? 'Đang xuất PDF…' : 'Exporting PDF…') : (isVi ? 'Tải PDF' : 'Download PDF') }}</span>
        </button>

        <RouterLink
          v-if="canEdit && page"
          :to="editPagePath"
          class="mt-1 inline-flex items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700"
          @click="closeMobile"
        >
          <Pencil class="size-3.5" />
          <span>{{ isVi ? 'Sửa trang này' : 'Edit page' }}</span>
        </RouterLink>

        <RouterLink
          v-if="canEdit"
          :to="workspacePath"
          class="mt-1 inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700"
          @click="closeMobile"
        >
          <LayoutDashboard class="size-3.5" />
          <span>{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
        </RouterLink>
      </nav>
    </div>
  </header>
</template>
