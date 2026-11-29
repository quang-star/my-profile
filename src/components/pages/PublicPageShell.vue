<script setup lang="ts">
import { computed, onBeforeUnmount, watch, watchEffect } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowLeft, EyeOff, LayoutDashboard, Lock, Pencil } from '@lucide/vue'
import Footer from '@/components/Footer.vue'
import Navbar from '@/components/Navbar.vue'
import DocumentCanvas from '@/components/doc-editor/DocumentCanvas.vue'
import NodeRenderer from '@/components/nodes/NodeRenderer.vue'
import { useAuth } from '@/composables/useAuth'
import { useI18n } from '@/composables/useI18n'
import { useNodes } from '@/composables/useNodes'
import { extractDocumentState, isDocumentTree } from '@/editor/documentUtils'
import { parsePageTheme, type PublicPageResponse } from '@/types/saas'
import { buildPageThemeStyle } from '@/utils/pageTheme'

const props = defineProps<{
  data: PublicPageResponse | null
  loading: boolean
  notFound: boolean
  errorText: string
}>()

const { isVi, contentLocale, setPageLocaleOverride } = useI18n()
const { user, isAuthenticated, isSuperAdmin } = useAuth()
const { nodesTree, setPublicNodes } = useNodes()

const isDocMode = computed(() => isDocumentTree(nodesTree.value))
const activeDocumentContent = computed(() => {
  if (!isDocMode.value) return null
  const { docVi, docEn } = extractDocumentState(nodesTree.value)
  return contentLocale.value === 'vi' ? docVi : docEn
})

watch(
  () => props.data,
  (val) => {
    if (val) {
      setPublicNodes(val.nodes, val.page.id)
    }
  },
  { immediate: true },
)

const theme = computed(() => parsePageTheme(props.data?.page.themeJson))
const themeStyle = computed(() => buildPageThemeStyle(theme.value))
const canEdit = computed(() =>
  !!props.data &&
  isAuthenticated.value &&
  (isSuperAdmin.value || user.value?.id === props.data.page.ownerId),
)
const workspacePath = computed(() => (user.value?.username ? `/@${user.value.username}/edit` : '/'))
const editPagePath = computed(() => {
  if (!props.data) return workspacePath.value
  if (user.value?.username && props.data.owner.username.toLowerCase() === user.value.username.toLowerCase()) {
    return `/@${user.value.username}/${props.data.page.slug}/edit`
  }
  return `/editor/${props.data.page.id}`
})

watchEffect(() => {
  if (props.data?.page.title) {
    document.title = props.data.page.title
  }
  const mode = theme.value.languageMode
  setPageLocaleOverride(mode === 'vi' || mode === 'en' ? mode : null)
})

onBeforeUnmount(() => {
  setPageLocaleOverride(null)
})
</script>

<template>
  <div
    class="cv-themed-canvas min-h-screen py-6 text-zinc-900 antialiased selection:bg-blue-200 selection:text-zinc-950"
    :style="themeStyle"
    :data-font-scale="theme.fontScale || 'md'"
  >
    <!-- Loading Skeleton -->
    <div v-if="loading" class="mx-auto max-w-5xl space-y-6 px-4 sm:px-6 lg:px-8">
      <div class="h-14 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
      <div class="h-56 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        <div class="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
      </div>
    </div>

    <!-- Not Found / Private Draft State -->
    <div v-else-if="notFound || errorText || !data" class="mx-auto max-w-md px-4 py-20 text-center">
      <div class="rounded-3xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-600">
          <Lock class="size-5" />
        </div>
        <h1 class="text-lg font-bold text-zinc-950">
          {{
            notFound
              ? (isVi ? 'Không tìm thấy trang' : 'Page not found')
              : (isVi ? 'Không thể tải trang' : 'Could not load page')
          }}
        </h1>
        <p class="mt-2 text-xs leading-relaxed text-zinc-500">
          {{
            notFound
              ? (isVi ? 'Trang này không tồn tại hoặc đang ở chế độ Bản nháp (riêng tư).' : 'This page does not exist or is currently set to private Draft.')
              : errorText
          }}
        </p>
        <div class="mt-6 flex flex-wrap justify-center gap-2">
          <RouterLink
            to="/"
            class="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <ArrowLeft class="size-3.5" />
            <span>{{ isVi ? 'Về trang chủ' : 'Back to home' }}</span>
          </RouterLink>
          <RouterLink
            v-if="isAuthenticated"
            :to="workspacePath"
            class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <LayoutDashboard class="size-3.5" />
            <span>{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
          </RouterLink>
        </div>
      </div>
    </div>

    <!-- Page Content -->
    <template v-else>
      <div
        v-if="data.page.visibility !== 'PUBLIC' && (data.page.visibility === 'DRAFT' || canEdit)"
        class="no-print mx-auto mb-4 max-w-5xl px-4 sm:px-6 lg:px-8"
      >
        <div
          class="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-4 py-2.5 text-xs shadow-xs"
          :class="
            data.page.visibility === 'DRAFT'
              ? 'border-amber-200 bg-amber-50/95 text-amber-950'
              : 'border-sky-200 bg-sky-50/95 text-sky-950'
          "
        >
          <div class="flex items-center gap-2 font-medium">
            <Lock v-if="data.page.visibility === 'DRAFT'" class="size-3.5 shrink-0 text-amber-700" />
            <EyeOff v-else class="size-3.5 shrink-0 text-sky-700" />
            <span>
              {{
                data.page.visibility === 'DRAFT'
                  ? (isVi
                    ? 'Chế độ xem thử: Trang đang là Bản nháp — người khác chưa thể xem.'
                    : 'Preview mode: This page is a Draft — others cannot view it yet.')
                  : (isVi
                    ? 'Chế độ Ẩn link (Unlisted): Chỉ người có đường dẫn trực tiếp mới xem được.'
                    : 'Unlisted mode: Only people with the direct link can view this page.')
              }}
            </span>
          </div>
          <RouterLink
            v-if="canEdit"
            :to="editPagePath"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-zinc-800"
          >
            <Pencil class="size-3" />
            <span>{{ isVi ? 'Chỉnh sửa / Xuất bản' : 'Edit / Publish' }}</span>
          </RouterLink>
        </div>
      </div>

      <div v-if="!theme.hideNavbar" class="mx-auto mb-6 max-w-5xl px-4 sm:px-6 lg:px-8">
        <Navbar :page="data.page" :owner="data.owner" :can-edit="canEdit" />
      </div>

      <!-- Subtle floating CTA for owner/admin if Navbar is hidden -->
      <div
        v-else-if="canEdit"
        class="no-print fixed right-4 top-4 z-40 flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white/95 p-1.5 text-xs shadow-sm backdrop-blur-sm"
      >
        <RouterLink
          :to="editPagePath"
          class="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
        >
          <Pencil class="size-3" />
          <span>{{ isVi ? 'Sửa trang này' : 'Edit' }}</span>
        </RouterLink>
        <RouterLink
          :to="workspacePath"
          class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold text-zinc-700 hover:bg-zinc-100"
        >
          <LayoutDashboard class="size-3" />
          <span>{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
        </RouterLink>
      </div>

      <main v-if="isDocMode && activeDocumentContent" class="mx-auto px-3 sm:px-6 lg:px-8">
        <DocumentCanvas :content="activeDocumentContent" :theme="theme" :editable="false" />
      </main>
      <main v-else class="cv-sections-stack mx-auto max-w-5xl space-y-6 px-4 sm:px-6 lg:px-8">
        <NodeRenderer v-for="node in nodesTree" :key="node.id" :node="node" />
      </main>

      <div class="mx-auto mt-8 max-w-5xl px-4 sm:px-6 lg:px-8">
        <Footer :owner="data.owner" />
      </div>
    </template>
  </div>
</template>
