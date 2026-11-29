<script setup lang="ts">
import { computed, reactive, ref, toRef, watch } from 'vue'
import { ExternalLink, FilePlus2, LayoutTemplate, Loader2, Lock, Sparkles, X } from '@lucide/vue'
import TemplateThumbnail from '@/components/pages/TemplateThumbnail.vue'
import { useAuth } from '@/composables/useAuth'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { nodeApi } from '@/services/nodeApi'
import { pageApi } from '@/services/pageApi'
import type { BlockState } from '@/types/node'
import type { PageSummary, TemplateSummary } from '@/types/saas'
import { formatApiError } from '@/utils/apiErrors'

type StartMode = 'guided' | 'template' | 'blank'

const props = withDefaults(
  defineProps<{
    open: boolean
    existingCount?: number
    initialTemplateId?: string
  }>(),
  {
    existingCount: 0,
    initialTemplateId: '',
  },
)

const emit = defineEmits<{
  close: []
  created: [page: PageSummary]
}>()

const { isVi } = useI18n()
const { user } = useAuth()
const { isLocked } = useFeatureFlags()
const templatesLocked = computed(() => isLocked('publicTemplatesEnabled'))
useModalEffects(toRef(props, 'open'), () => emit('close'))

const title = ref('')
const slug = ref('')
const description = ref('')
const slugEdited = ref(false)
const startMode = ref<StartMode>('guided')
const fromTemplateId = ref('')
const templates = ref<TemplateSummary[]>([])
const loadingTemplates = ref(false)
const saving = ref(false)
const errorText = ref('')

const quickForm = reactive({
  role: '',
  bio: '',
  contact: '',
  socialUrl: '',
})

function toSlug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function buildGuidedStarterBlocks(): BlockState[] {
  const displayName = user.value?.displayName?.trim() || title.value.trim() || 'Your Name'
  const roleVi = quickForm.role.trim() || 'Chức danh / Vị trí ứng tuyển (vd: Product Designer · Frontend Developer)'
  const roleEn = quickForm.role.trim() || 'Role / Target Position (e.g. Product Designer · Frontend Developer)'
  const bioVi = quickForm.bio.trim() || 'Tóm tắt ngắn gọn 1–2 câu về thế mạnh chuyên môn, kinh nghiệm nổi bật và định hướng nghề nghiệp của bạn.'
  const bioEn = quickForm.bio.trim() || 'A concise 1–2 sentence summary highlighting your core strengths, key achievements, and career focus.'
  const contactRaw = quickForm.contact.trim()
  const socialRaw = quickForm.socialUrl.trim()

  const blocks: BlockState[] = [
    {
      id: 'sec-hero',
      parentId: null,
      tag: 'section',
      sortOrder: 0,
      attrs: {
        anchor: 'about',
        canvasLabel: isVi.value ? 'Giới thiệu' : 'About',
        navLabel: isVi.value ? 'Giới thiệu' : 'About',
        padding: 'none',
        bgColor: 'transparent',
      },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'hero-main',
      parentId: 'sec-hero',
      tag: 'card',
      sortOrder: 0,
      attrs: {
        bgColor: '#ffffff',
        borderColor: '#e4e4e7',
        rounded: 'lg',
        padding: 'lg',
      },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'hero-top',
      parentId: 'hero-main',
      tag: 'card',
      sortOrder: 0,
      attrs: {
        bgColor: 'transparent',
        borderColor: 'transparent',
        rounded: 'none',
        padding: 'none',
        stackDirection: 'row',
        stackJustify: 'space-between',
        stackWrap: true,
        gap: 3,
      },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'hero-identity',
      parentId: 'hero-top',
      tag: 'card',
      sortOrder: 0,
      attrs: {
        bgColor: 'transparent',
        borderColor: 'transparent',
        rounded: 'none',
        padding: 'none',
        gap: 1,
      },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'hero-name',
      parentId: 'hero-identity',
      tag: 'heading',
      sortOrder: 0,
      attrs: { level: 'h1', fontSize: '3xl', textColor: '#18181b' },
      contentVi: displayName,
      contentEn: displayName,
    },
    {
      id: 'hero-role',
      parentId: 'hero-identity',
      tag: 'text',
      sortOrder: 1,
      attrs: { fontSize: 'sm', textColor: '#1d4ed8' },
      contentVi: `<p><strong>${escapeHtml(roleVi)}</strong></p>`,
      contentEn: `<p><strong>${escapeHtml(roleEn)}</strong></p>`,
    },
    {
      id: 'hero-status',
      parentId: 'hero-top',
      tag: 'badge',
      sortOrder: 1,
      attrs: {
        bgColor: '#eff6ff',
        textColor: '#1e40af',
        borderColor: '#bfdbfe',
        dotColor: '#2563eb',
      },
      contentVi: 'Sẵn sàng cơ hội mới',
      contentEn: 'Open to opportunities',
    },
    {
      id: 'hero-bio',
      parentId: 'hero-main',
      tag: 'text',
      sortOrder: 1,
      attrs: { fontSize: 'sm', textColor: '#52525b' },
      contentVi: `<p>${escapeHtml(bioVi)}</p>`,
      contentEn: `<p>${escapeHtml(bioEn)}</p>`,
    },
    {
      id: 'hero-divider',
      parentId: 'hero-main',
      tag: 'divider',
      sortOrder: 2,
      attrs: { borderColor: '#f4f4f5' },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'hero-actions',
      parentId: 'hero-main',
      tag: 'badge-group',
      sortOrder: 3,
      attrs: { gap: 3 },
      contentVi: '',
      contentEn: '',
    },
  ]

  let actionSortOrder = 0
  if (contactRaw) {
    const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactRaw)
    const looksLikePhone = /^[+\d][\d\s().-]{6,}$/.test(contactRaw)
    if (looksLikeEmail) {
      blocks.push({
        id: 'hero-contact-item',
        parentId: 'hero-actions',
        tag: 'link-button',
        sortOrder: actionSortOrder++,
        attrs: {
          href: `mailto:${contactRaw}`,
          icon: 'mail',
          bgColor: '#1d4ed8',
          textColor: '#ffffff',
          borderColor: '#1d4ed8',
          rounded: 'lg',
        },
        contentVi: contactRaw,
        contentEn: contactRaw,
      })
    } else if (looksLikePhone) {
      blocks.push({
        id: 'hero-contact-item',
        parentId: 'hero-actions',
        tag: 'link-button',
        sortOrder: actionSortOrder++,
        attrs: {
          href: `tel:${contactRaw.replace(/\s+/g, '')}`,
          icon: 'phone',
          bgColor: '#1d4ed8',
          textColor: '#ffffff',
          borderColor: '#1d4ed8',
          rounded: 'lg',
        },
        contentVi: contactRaw,
        contentEn: contactRaw,
      })
    } else {
      blocks.push({
        id: 'hero-contact-item',
        parentId: 'hero-actions',
        tag: 'badge',
        sortOrder: actionSortOrder++,
        attrs: {
          icon: 'mail',
          bgColor: '#f4f4f5',
          textColor: '#27272a',
          borderColor: '#e4e4e7',
          rounded: 'lg',
        },
        contentVi: contactRaw,
        contentEn: contactRaw,
      })
    }
  }

  if (socialRaw) {
    const href = normalizeUrl(socialRaw)
    const isGithub = href.toLowerCase().includes('github.com')
    blocks.push({
      id: 'hero-social-item',
      parentId: 'hero-actions',
      tag: 'link-button',
      sortOrder: actionSortOrder++,
      attrs: {
        href,
        target: '_blank',
        icon: isGithub ? 'github' : 'globe',
        bgColor: '#ffffff',
        textColor: '#18181b',
        borderColor: '#e4e4e7',
        rounded: 'lg',
      },
      contentVi: socialRaw.replace(/^https?:\/\//i, '').replace(/\/$/, ''),
      contentEn: socialRaw.replace(/^https?:\/\//i, '').replace(/\/$/, ''),
    })
  }

  // Projects / Experience starter section
  blocks.push(
    {
      id: 'sec-projects',
      parentId: null,
      tag: 'section',
      sortOrder: 1,
      attrs: {
        anchor: 'projects',
        canvasLabel: isVi.value ? 'Dự án' : 'Projects',
        navLabel: isVi.value ? 'Dự án' : 'Projects',
        padding: 'sm',
        bgColor: 'transparent',
      },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'projects-heading',
      parentId: 'sec-projects',
      tag: 'heading',
      sortOrder: 0,
      attrs: { level: 'h2', fontSize: 'xl', textColor: '#18181b' },
      contentVi: 'Dự án & Kinh nghiệm nổi bật',
      contentEn: 'Featured Projects & Experience',
    },
    {
      id: 'projects-grid',
      parentId: 'sec-projects',
      tag: 'grid',
      sortOrder: 1,
      attrs: { cols: 2, gap: 4 },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'proj-card-1',
      parentId: 'projects-grid',
      tag: 'card',
      sortOrder: 0,
      attrs: { bgColor: '#ffffff', borderColor: '#e4e4e7', rounded: 'lg', padding: 'md' },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'proj-1-title',
      parentId: 'proj-card-1',
      tag: 'heading',
      sortOrder: 0,
      attrs: { level: 'h3', fontSize: 'lg', textColor: '#18181b' },
      contentVi: 'Dự án tiêu biểu #1',
      contentEn: 'Featured Project #1',
    },
    {
      id: 'proj-1-desc',
      parentId: 'proj-card-1',
      tag: 'text',
      sortOrder: 1,
      attrs: { fontSize: 'sm', textColor: '#52525b' },
      contentVi: '<p>Mô tả ngắn về bài toán, vai trò của bạn và kết quả đạt được (vd: tăng 35% hiệu năng / phục vụ 10.000 người dùng).</p>',
      contentEn: '<p>Short description of the problem, your role, and measurable impact (e.g. improved performance by 35%).</p>',
    },
    {
      id: 'proj-1-tags',
      parentId: 'proj-card-1',
      tag: 'badge-group',
      sortOrder: 2,
      attrs: { gap: 2 },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'proj-1-b1',
      parentId: 'proj-1-tags',
      tag: 'badge',
      sortOrder: 0,
      attrs: { bgColor: '#f4f4f5', textColor: '#27272a', borderColor: '#e4e4e7' },
      contentVi: 'Kỹ năng chính',
      contentEn: 'Core Skill',
    },
    {
      id: 'proj-1-b2',
      parentId: 'proj-1-tags',
      tag: 'badge',
      sortOrder: 1,
      attrs: { bgColor: '#eff6ff', textColor: '#1e40af', borderColor: '#bfdbfe' },
      contentVi: '2026',
      contentEn: '2026',
    },
    {
      id: 'proj-card-2',
      parentId: 'projects-grid',
      tag: 'card',
      sortOrder: 1,
      attrs: { bgColor: '#ffffff', borderColor: '#e4e4e7', rounded: 'lg', padding: 'md' },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'proj-2-title',
      parentId: 'proj-card-2',
      tag: 'heading',
      sortOrder: 0,
      attrs: { level: 'h3', fontSize: 'lg', textColor: '#18181b' },
      contentVi: 'Kinh nghiệm / Hoạt động #2',
      contentEn: 'Experience / Highlight #2',
    },
    {
      id: 'proj-2-desc',
      parentId: 'proj-card-2',
      tag: 'text',
      sortOrder: 1,
      attrs: { fontSize: 'sm', textColor: '#52525b' },
      contentVi: '<p>Nhấn đúp vào đoạn chữ này trong trình chỉnh sửa để cập nhật công ty, thời gian và thành tựu của bạn.</p>',
      contentEn: '<p>Double-click this text in the editor to fill in your organization, timeline, and key achievements.</p>',
    },
    {
      id: 'proj-2-tags',
      parentId: 'proj-card-2',
      tag: 'badge-group',
      sortOrder: 2,
      attrs: { gap: 2 },
      contentVi: '',
      contentEn: '',
    },
    {
      id: 'proj-2-b1',
      parentId: 'proj-2-tags',
      tag: 'badge',
      sortOrder: 0,
      attrs: { bgColor: '#f4f4f5', textColor: '#27272a', borderColor: '#e4e4e7' },
      contentVi: 'Thành tựu',
      contentEn: 'Achievement',
    },
  )

  // Contact section
  return blocks
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    const isFirstPage = (props.existingCount ?? user.value?.usedPages ?? 0) === 0
    const displayName = user.value?.displayName?.trim()
    if (isFirstPage) {
      title.value = displayName ? `${displayName} — Portfolio` : (isVi.value ? 'Portfolio của tôi' : 'My Portfolio')
      slug.value = 'portfolio'
    } else {
      title.value = ''
      slug.value = ''
    }
    description.value = ''
    slugEdited.value = false
    const presetTpl = templatesLocked.value ? '' : (props.initialTemplateId?.trim() || '')
    startMode.value = presetTpl ? 'template' : 'guided'
    fromTemplateId.value = presetTpl
    quickForm.role = ''
    quickForm.bio = ''
    quickForm.contact = user.value?.email || ''
    quickForm.socialUrl = ''
    errorText.value = ''

    loadingTemplates.value = true
    try {
      templates.value = await pageApi.getPublicTemplates()
      if (presetTpl) {
        const matched = templates.value.find((t) => t.id === presetTpl)
        if (matched && !title.value) {
          title.value = matched.title
        }
      }
    } catch {
      templates.value = []
    } finally {
      loadingTemplates.value = false
    }
  },
)

watch(title, (val) => {
  if (!slugEdited.value) {
    slug.value = toSlug(val) || 'portfolio'
  }
})

function selectMode(mode: StartMode) {
  if (mode === 'template' && templatesLocked.value) return
  startMode.value = mode
  if (mode === 'template' && !fromTemplateId.value && templates.value.length > 0) {
    fromTemplateId.value = templates.value[0].id
  }
}

function onSlugInput(event: Event) {
  slugEdited.value = true
  slug.value = (event.target as HTMLInputElement).value.toLowerCase().replace(/[^a-z0-9-]/g, '')
}

async function handleSubmit() {
  errorText.value = ''
  const cleanTitle = title.value.trim()
  const cleanSlug = slug.value.trim()
  if (!cleanTitle) {
    errorText.value = isVi.value ? 'Vui lòng nhập tên bản.' : 'Please enter a page title.'
    return
  }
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
  if (startMode.value === 'template' && !fromTemplateId.value) {
    errorText.value = isVi.value ? 'Vui lòng chọn một mẫu từ thư viện.' : 'Please select a template.'
    return
  }

  saving.value = true
  try {
    const resolvedDescription = description.value.trim() || (startMode.value === 'guided' ? quickForm.role.trim() : '')
    const created = await pageApi.createPage({
      title: cleanTitle,
      slug: cleanSlug,
      description: resolvedDescription,
      visibility: 'DRAFT',
      fromTemplateId: startMode.value === 'template' ? fromTemplateId.value : undefined,
    })

    if (startMode.value === 'guided') {
      await nodeApi.importNodes(created.id, buildGuidedStarterBlocks())
    }

    emit('created', created)
    emit('close')
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Không thể tạo trang mới.', 'Failed to create page')
  } finally {
    saving.value = false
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
      :aria-label="isVi ? 'Tạo bản mới' : 'Create new page'"
      @click.self="!saving && emit('close')"
    >
      <div class="flex max-h-[90vh] w-full max-w-xl flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <FilePlus2 class="size-4" />
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-950">
                {{ isVi ? 'Tạo bản trang mới' : 'Create a new page' }}
              </h2>
              <p class="text-[11px] text-slate-500">
                {{ isVi ? 'Khởi tạo nhanh trong vài giây rồi chỉnh sửa trực quan.' : 'Quick-start in seconds and customize visually.' }}
              </p>
            </div>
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

        <form class="flex-1 space-y-4 overflow-y-auto p-6" @submit.prevent="handleSubmit">
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>{{ isVi ? 'Tên bản' : 'Page title' }}</span>
              <input
                v-model="title"
                type="text"
                required
                maxlength="160"
                :placeholder="isVi ? 'vd: CV Java Backend 2026' : 'e.g. Backend Developer CV'"
                class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              />
            </label>

            <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>Slug (URL)</span>
              <input
                :value="slug"
                type="text"
                required
                maxlength="64"
                placeholder="portfolio"
                class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                @input="onSlugInput"
              />
            </label>
          </div>

          <div class="grid gap-2">
            <span class="text-xs font-semibold text-slate-700">
              {{ isVi ? 'Khởi tạo từ' : 'Start from' }}
            </span>

            <div class="grid gap-2">
              <!-- Option 1: Guided Quick-Start -->
              <div
                class="rounded-2xl border transition-colors"
                :class="startMode === 'guided' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200 hover:bg-slate-50'"
              >
                <button
                  type="button"
                  class="flex w-full items-start gap-3 p-3.5 text-left"
                  @click="selectMode('guided')"
                >
                  <Sparkles class="mt-0.5 size-4 shrink-0 text-blue-700" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-bold text-slate-900">
                        {{ isVi ? 'Tạo nhanh theo thông tin của bạn' : 'Guided Quick-Start' }}
                      </span>
                      <span class="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                        {{ isVi ? 'Khuyên dùng' : 'Recommended' }}
                      </span>
                    </div>
                    <div class="mt-0.5 text-[11px] text-slate-500">
                      {{
                        isVi
                          ? 'Điền nhanh vài thông tin bên dưới — hệ thống tự dựng sẵn trang Hero, Dự án và thông tin liên hệ.'
                          : 'Fill in a few optional details — automatically generates Hero, Projects, and direct contact links.'
                      }}
                    </div>
                  </div>
                </button>

                <div v-if="startMode === 'guided'" class="space-y-3 border-t border-blue-200/70 px-3.5 pb-4 pt-3">
                  <label class="grid gap-1 text-[11px] font-semibold text-slate-700">
                    <span>{{ isVi ? 'Chức danh / Vị trí ứng tuyển' : 'Role / Target title' }}</span>
                    <input
                      v-model="quickForm.role"
                      type="text"
                      maxlength="140"
                      :placeholder="isVi ? 'vd: Frontend Developer · UI/UX Designer' : 'e.g. Frontend Developer · Marketing Executive'"
                      class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-blue-600"
                    />
                  </label>

                  <label class="grid gap-1 text-[11px] font-semibold text-slate-700">
                    <span>{{ isVi ? 'Giới thiệu ngắn (1–2 câu)' : 'Short bio (1–2 sentences)' }}</span>
                    <textarea
                      v-model="quickForm.bio"
                      rows="2"
                      maxlength="400"
                      :placeholder="isVi ? 'Kinh nghiệm nổi bật và giá trị bạn mang lại…' : 'Your key strengths, experience, and what you build…'"
                      class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-blue-600"
                    />
                  </label>

                  <div class="grid gap-2.5 sm:grid-cols-2">
                    <label class="grid gap-1 text-[11px] font-semibold text-slate-700">
                      <span>{{ isVi ? 'Email / SĐT liên hệ' : 'Contact email / phone' }}</span>
                      <input
                        v-model="quickForm.contact"
                        type="text"
                        maxlength="120"
                        placeholder="you@example.com / 09xx…"
                        class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-blue-600"
                      />
                    </label>

                    <label class="grid gap-1 text-[11px] font-semibold text-slate-700">
                      <span>{{ isVi ? 'Link LinkedIn / GitHub / Web' : 'LinkedIn / GitHub / Website' }}</span>
                      <input
                        v-model="quickForm.socialUrl"
                        type="text"
                        maxlength="200"
                        placeholder="https://github.com/username"
                        class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-blue-600"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <!-- Option 2: Templates -->
              <div
                class="rounded-2xl border transition-colors"
                :class="templatesLocked ? 'border-amber-200 bg-amber-50/50' : startMode === 'template' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200 hover:bg-slate-50'"
              >
                <button
                  type="button"
                  class="flex w-full items-start gap-3 p-3.5 text-left disabled:cursor-not-allowed disabled:opacity-75"
                  :disabled="templatesLocked"
                  @click="selectMode('template')"
                >
                  <Lock v-if="templatesLocked" class="mt-0.5 size-4 shrink-0 text-amber-700" />
                  <LayoutTemplate v-else class="mt-0.5 size-4 shrink-0 text-indigo-600" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold text-slate-900">
                        {{ isVi ? 'Chọn từ Thư viện Mẫu' : 'Start from Templates' }}
                      </span>
                      <span v-if="templatesLocked" class="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                        Coming soon
                      </span>
                    </div>
                    <div class="mt-0.5 text-[11px] text-slate-500">
                      {{
                        templatesLocked
                          ? (isVi ? 'Tính năng tạo trang từ mẫu công khai đang tạm khóa.' : 'Creating pages from public templates is temporarily locked.')
                          : (isVi ? 'Sao chép bố cục có sẵn và xem thử trước khi chọn.' : 'Clone a curated template and preview it live before picking.')
                      }}
                    </div>
                  </div>
                </button>

                <div v-if="startMode === 'template'" class="space-y-2 border-t border-blue-200/70 px-3.5 pb-3.5 pt-3">
                  <div v-if="loadingTemplates" class="flex items-center gap-2 py-2 text-xs text-slate-500">
                    <Loader2 class="size-3.5 animate-spin" />
                    <span>{{ isVi ? 'Đang tải thư viện mẫu…' : 'Loading templates…' }}</span>
                  </div>

                  <p v-else-if="templates.length === 0" class="py-2 text-xs text-slate-500">
                    {{ isVi ? 'Chưa có mẫu công khai nào.' : 'No public templates available yet.' }}
                  </p>

                  <div v-else class="grid max-h-60 gap-2 overflow-y-auto pr-0.5">
                    <div
                      v-for="tpl in templates"
                      :key="tpl.id"
                      role="button"
                      tabindex="0"
                      class="flex cursor-pointer items-center gap-2.5 rounded-xl border bg-white p-2 text-left transition-colors"
                      :class="fromTemplateId === tpl.id ? 'border-blue-600 ring-1 ring-blue-600/30' : 'border-slate-200 hover:border-slate-300'"
                      @click="fromTemplateId = tpl.id"
                      @keydown.enter.prevent="fromTemplateId = tpl.id"
                      @keydown.space.prevent="fromTemplateId = tpl.id"
                    >
                      <TemplateThumbnail :template="tpl" compact />
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-2">
                          <span class="truncate text-xs font-bold text-slate-900">{{ tpl.title }}</span>
                          <span class="shrink-0 font-mono text-[10px] text-slate-500">@{{ tpl.ownerUsername }}</span>
                        </div>
                        <p v-if="tpl.description" class="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                          {{ tpl.description }}
                        </p>
                      </div>
                      <a
                        :href="`/@${tpl.ownerUsername}/${tpl.slug}`"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950"
                        :title="isVi ? 'Xem thử mẫu' : 'Preview template'"
                        @click.stop
                      >
                        <span>{{ isVi ? 'Xem thử' : 'Preview' }}</span>
                        <ExternalLink class="size-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Option 3: Blank page -->
              <button
                type="button"
                class="flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors"
                :class="startMode === 'blank' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200 hover:bg-slate-50'"
                @click="selectMode('blank')"
              >
                <FilePlus2 class="mt-0.5 size-4 shrink-0 text-slate-600" />
                <div>
                  <div class="text-xs font-bold text-slate-900">
                    {{ isVi ? 'Trang trống tối giản' : 'Blank page' }}
                  </div>
                  <div class="mt-0.5 text-[11px] text-slate-500">
                    {{ isVi ? 'Bắt đầu với 1 khung tối giản để tự do sáng tạo từ đầu.' : 'Start with a minimal blank canvas and build from scratch.' }}
                  </div>
                </div>
              </button>
            </div>
          </div>

          <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>{{ isVi ? 'Mô tả ngắn cho trang (tùy chọn)' : 'Short page description (optional)' }}</span>
            <input
              v-model="description"
              type="text"
              maxlength="500"
              :placeholder="isVi ? 'Dùng khi chia sẻ link lên Zalo / LinkedIn…' : 'Used for link previews and dashboard summary…'"
              class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </label>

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
              class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              :disabled="saving"
            >
              <Loader2 v-if="saving" class="size-3.5 animate-spin" />
              <span>{{ saving ? (isVi ? 'Đang khởi tạo…' : 'Creating…') : (isVi ? 'Tạo & mở trình chỉnh sửa' : 'Create & open editor') }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
