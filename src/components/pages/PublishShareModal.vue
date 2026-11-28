<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  Check, Copy, ExternalLink, Eye, EyeOff, Globe, Home, Image as ImageIcon, Loader2, Lock, Pencil, Share2, X,
} from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { pageApi } from '@/services/pageApi'
import { parsePageTheme, type PageSummary, type PageVisibility } from '@/types/saas'

const props = withDefaults(
  defineProps<{
    open: boolean
    page: PageSummary | null
    username?: string
  }>(),
  {
    username: undefined,
  },
)

const emit = defineEmits<{
  close: []
  updated: [page: PageSummary]
  openSettings: []
  openAccount: []
}>()

const { isVi } = useI18n()
const { user } = useAuth()
const saving = ref(false)
const copied = ref(false)
const errorText = ref('')
const ogFailed = ref(false)
const slugDraft = ref('')
const slugSaved = ref(false)

useModalEffects(toRef(props, 'open'), () => {
  if (!saving.value) emit('close')
})

const ownerUsername = computed(() => props.username || user.value?.username || '')
const theme = computed(() => parsePageTheme(props.page?.themeJson))

watch(
  () => [props.open, props.page?.slug, theme.value.ogImageUrl] as const,
  ([open, slug]) => {
    if (open && slug !== undefined) {
      slugDraft.value = slug
    }
    ogFailed.value = false
    errorText.value = ''
    slugSaved.value = false
  },
  { immediate: true },
)

function onSlugInput(event: Event) {
  slugDraft.value = (event.target as HTMLInputElement).value
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 64)
  slugSaved.value = false
}

const slugChanged = computed(() => !!props.page && slugDraft.value.trim() !== props.page.slug)

async function saveSlug() {
  if (!props.page || saving.value) return
  const nextSlug = slugDraft.value.trim()
  if (!/^[a-z0-9-]{1,64}$/.test(nextSlug)) {
    errorText.value = isVi.value
      ? 'Đường dẫn trang (slug) chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang -.'
      : 'Page slug must contain only lowercase letters, numbers, and hyphens.'
    return
  }
  saving.value = true
  errorText.value = ''
  try {
    const updated = await pageApi.updatePage(props.page.id, {
      title: props.page.title,
      slug: nextSlug,
      description: props.page.description || '',
      visibility: (props.page.visibility as PageVisibility) || 'DRAFT',
      isPrimary: props.page.isPrimary,
      cvPdfUrl: props.page.cvPdfUrl ?? null,
      themeJson: props.page.themeJson || '{}',
    })
    slugSaved.value = true
    emit('updated', updated)
    setTimeout(() => { slugSaved.value = false }, 1800)
  } catch (err) {
    errorText.value = err instanceof Error
      ? err.message
      : isVi.value ? 'Không thể cập nhật đường dẫn trang.' : 'Failed to update page link.'
  } finally {
    saving.value = false
  }
}

const sharePath = computed(() => {
  if (!props.page || !ownerUsername.value) return ''
  return props.page.isPrimary && props.page.visibility === 'PUBLIC'
    ? `/@${ownerUsername.value}`
    : `/@${ownerUsername.value}/${props.page.slug}`
})

const fullShareUrl = computed(() => {
  if (!sharePath.value) return ''
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}${sharePath.value}`
})

const shareHost = computed(() => {
  if (typeof window === 'undefined') return 'my-profile'
  return window.location.host
})

const visibilityOptions: Array<{
  value: PageVisibility
  labelVi: string
  labelEn: string
  descVi: string
  descEn: string
}> = [
  {
    value: 'PUBLIC',
    labelVi: 'Công khai',
    labelEn: 'Public',
    descVi: 'Mọi người đều có thể xem và tìm thấy.',
    descEn: 'Anyone can view and access this page.',
  },
  {
    value: 'UNLISTED',
    labelVi: 'Ẩn link',
    labelEn: 'Unlisted',
    descVi: 'Chỉ người có đường dẫn trực tiếp mới xem được.',
    descEn: 'Only people with the direct link can view.',
  },
  {
    value: 'DRAFT',
    labelVi: 'Bản nháp',
    labelEn: 'Draft',
    descVi: 'Riêng tư — chỉ mình bạn xem được khi đăng nhập.',
    descEn: 'Private — only visible to you while signed in.',
  },
]

async function saveQuickUpdate(nextVisibility: PageVisibility, nextIsPrimary: boolean) {
  if (!props.page || saving.value) return
  saving.value = true
  errorText.value = ''
  try {
    const updated = await pageApi.updatePage(props.page.id, {
      title: props.page.title,
      slug: props.page.slug,
      description: props.page.description || '',
      visibility: nextVisibility,
      isPrimary: nextIsPrimary,
      cvPdfUrl: props.page.cvPdfUrl ?? null,
      themeJson: props.page.themeJson || '{}',
    })
    emit('updated', updated)
  } catch (err) {
    errorText.value = err instanceof Error
      ? err.message
      : isVi.value ? 'Không thể cập nhật trạng thái trang.' : 'Failed to update page settings.'
  } finally {
    saving.value = false
  }
}

function setVisibility(visibility: PageVisibility) {
  if (!props.page || props.page.visibility === visibility) return
  void saveQuickUpdate(visibility, props.page.isPrimary)
}

function togglePrimary() {
  if (!props.page) return
  const currentVis = (props.page.visibility as PageVisibility) || 'DRAFT'
  void saveQuickUpdate(currentVis, !props.page.isPrimary)
}

async function copyShareUrl() {
  if (!fullShareUrl.value) return
  try {
    await navigator.clipboard.writeText(fullShareUrl.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1800)
  } catch {
    // ignore clipboard restrictions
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
      :aria-label="isVi ? 'Xuất bản & Chia sẻ' : 'Publish & Share'"
      data-editor-control
      @click.self="!saving && emit('close')"
    >
      <div class="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Share2 class="size-4" />
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-950">
                {{ isVi ? 'Xuất bản & Chia sẻ trang' : 'Publish & Share Page' }}
              </h2>
              <p class="max-w-xs truncate text-[11px] text-slate-500">
                {{ page.title }}
              </p>
            </div>
          </div>
          <button
            type="button"
            class="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            :disabled="saving"
            :aria-label="isVi ? 'Đóng' : 'Close'"
            @click="emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>

        <!-- Body -->
        <div class="flex-1 space-y-5 overflow-y-auto p-6">
          <p v-if="errorText" role="alert" class="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {{ errorText }}
          </p>

          <!-- 1-Click Visibility Switcher -->
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-800">
                {{ isVi ? 'Chế độ hiển thị (1 chạm)' : 'Visibility (1-click switch)' }}
              </span>
              <span v-if="saving" class="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700">
                <Loader2 class="size-3 animate-spin" />
                <span>{{ isVi ? 'Đang lưu…' : 'Saving…' }}</span>
              </span>
            </div>

            <div class="grid gap-2 sm:grid-cols-3">
              <button
                v-for="opt in visibilityOptions"
                :key="opt.value"
                type="button"
                :disabled="saving"
                class="flex flex-col items-start rounded-2xl border p-3 text-left transition-all disabled:opacity-60"
                :class="
                  page.visibility === opt.value
                    ? opt.value === 'PUBLIC'
                      ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/25'
                      : opt.value === 'UNLISTED'
                        ? 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-500/30'
                        : 'border-slate-700 bg-slate-100/80 ring-1 ring-slate-700/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                "
                @click="setVisibility(opt.value)"
              >
                <div class="flex w-full items-center justify-between gap-1.5">
                  <span class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Globe v-if="opt.value === 'PUBLIC'" class="size-3.5 text-blue-600" />
                    <EyeOff v-else-if="opt.value === 'UNLISTED'" class="size-3.5 text-sky-600" />
                    <Lock v-else class="size-3.5 text-slate-600" />
                    <span>{{ isVi ? opt.labelVi : opt.labelEn }}</span>
                  </span>
                  <Check v-if="page.visibility === opt.value" class="size-3.5 text-blue-700" />
                </div>
                <span class="mt-1 text-[11px] leading-snug text-slate-500">
                  {{ isVi ? opt.descVi : opt.descEn }}
                </span>
              </button>
            </div>
          </div>

          <!-- Primary Page Toggle -->
          <button
            type="button"
            :disabled="saving"
            class="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-100/70 disabled:opacity-60"
            @click="togglePrimary"
          >
            <div class="flex items-center gap-3">
              <div
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                :class="page.isPrimary ? 'bg-blue-100 text-blue-700' : 'bg-white text-slate-500 border border-slate-200'"
              >
                <Home class="size-4" />
              </div>
              <div>
                <p class="text-xs font-bold text-slate-900">
                  {{ isVi ? 'Đặt làm trang chính' : 'Set as primary page' }}
                  <span v-if="ownerUsername" class="font-mono font-semibold text-blue-700">
                    (/@{{ ownerUsername }})
                  </span>
                </p>
                <p class="text-[11px] text-slate-500">
                  {{
                    isVi
                      ? 'Khi công khai, đường dẫn ngắn /@username sẽ mở trực tiếp trang này.'
                      : 'When public, your short URL /@username opens this page directly.'
                  }}
                </p>
              </div>
            </div>
            <span
              class="inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors"
              :class="page.isPrimary ? 'bg-blue-600 justify-end' : 'bg-slate-300 justify-start'"
            >
              <span class="h-4 w-4 rounded-full bg-white shadow-xs" />
            </span>
          </button>

          <!-- Shareable URL Box -->
          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-bold text-slate-800">
                {{ isVi ? 'Đường dẫn chia sẻ' : 'Shareable link' }}
              </span>
              <div class="flex items-center gap-2">
                <button
                  v-if="ownerUsername"
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                  @click="emit('openAccount')"
                >
                  <Pencil class="size-3" />
                  <span>{{ isVi ? `Đổi @${ownerUsername}` : `Edit @${ownerUsername}` }}</span>
                </button>
                <span
                  v-if="page.visibility === 'DRAFT'"
                  class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                >
                  {{ isVi ? 'Đang là Bản nháp — chỉ bạn xem được' : 'Draft — only visible to you' }}
                </span>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <div class="flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <span class="truncate font-mono text-xs text-slate-700">
                  {{ fullShareUrl || (isVi ? 'Chưa có đường dẫn' : 'Unavailable') }}
                </span>
              </div>

              <button
                type="button"
                :disabled="!fullShareUrl"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
                @click="copyShareUrl"
              >
                <Check v-if="copied" class="size-3.5 text-blue-600" />
                <Copy v-else class="size-3.5" />
                <span>{{ copied ? (isVi ? 'Đã chép' : 'Copied') : (isVi ? 'Copy link' : 'Copy link') }}</span>
              </button>

              <RouterLink
                v-if="sharePath"
                :to="sharePath"
                target="_blank"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800"
              >
                <Eye class="size-3.5" />
                <span>{{ isVi ? 'Mở trang' : 'Open page' }}</span>
                <ExternalLink class="size-3 opacity-80" />
              </RouterLink>
            </div>

            <!-- Inline Page Slug Editor -->
            <form class="flex flex-wrap items-center gap-2 pt-1" @submit.prevent="saveSlug">
              <div class="flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-blue-600">
                <span class="shrink-0 border-r border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-500">
                  /@{{ ownerUsername || 'username' }}/
                </span>
                <input
                  :value="slugDraft"
                  type="text"
                  maxlength="64"
                  :placeholder="isVi ? 'duong-dan-trang' : 'page-slug'"
                  class="min-w-0 flex-1 px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none"
                  @input="onSlugInput"
                />
              </div>
              <button
                type="submit"
                :disabled="saving || !slugChanged"
                class="inline-flex shrink-0 items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Check v-if="slugSaved" class="size-3.5 text-blue-600" />
                <span>{{ slugSaved ? (isVi ? 'Đã lưu' : 'Saved') : (isVi ? 'Đổi slug' : 'Save slug') }}</span>
              </button>
            </form>
          </div>

          <!-- Social Share Preview Card (Zalo / Facebook / LinkedIn) -->
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-800">
                {{ isVi ? 'Xem trước khi gửi link (Zalo / Facebook / LinkedIn)' : 'Social link preview (Zalo / Facebook / LinkedIn)' }}
              </span>
              <button
                type="button"
                class="text-[11px] font-semibold text-blue-700 hover:underline"
                @click="emit('openSettings')"
              >
                {{ theme.ogImageUrl ? (isVi ? 'Đổi ảnh OG' : 'Change OG image') : (isVi ? '+ Thêm ảnh OG' : '+ Add OG image') }}
              </button>
            </div>

            <div class="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-xs">
              <div class="relative aspect-[1.91/1] w-full overflow-hidden border-b border-slate-200 bg-gradient-to-br from-blue-50 via-white to-slate-100">
                <img
                  v-if="theme.ogImageUrl && !ogFailed"
                  :src="theme.ogImageUrl"
                  :alt="page.title"
                  class="h-full w-full object-cover"
                  @error="ogFailed = true"
                />
                <div v-else class="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
                  <div class="flex h-11 w-11 items-center justify-center rounded-2xl border border-blue-200 bg-white text-blue-700 shadow-xs">
                    <ImageIcon class="size-5" />
                  </div>
                  <p class="max-w-xs text-xs font-semibold text-slate-700">
                    {{ page.title }}
                  </p>
                  <p class="text-[11px] text-slate-500">
                    {{
                      isVi
                        ? 'Chưa có ảnh xem trước (OG Image) — thêm trong Cài đặt để thẻ chia sẻ nổi bật hơn.'
                        : 'No OG preview image yet — add one in Page Settings.'
                    }}
                  </p>
                </div>
              </div>

              <div class="space-y-1 bg-white px-4 py-3">
                <p class="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  {{ shareHost }}
                </p>
                <p class="truncate text-sm font-bold text-slate-900">
                  {{ page.title }}
                </p>
                <p class="line-clamp-2 text-xs text-slate-500">
                  {{
                    page.description?.trim()
                      || (isVi ? 'Portfolio & Hồ sơ năng lực cá nhân.' : 'Personal portfolio & resume page.')
                  }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
