<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Bold,
  Check,
  Columns2,
  ExternalLink,
  FileDown,
  Italic,
  Languages,
  Pencil,
  RotateCcw,
  Sparkles,
  Table2,
} from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'

const props = withDefaults(
  defineProps<{
    handle?: string
  }>(),
  {
    handle: '',
  },
)

const { isVi } = useI18n()

type StudioMode = 'editor' | 'ai' | 'bilingual' | 'pdf'

const activeMode = ref<StudioMode>('editor')
const accentHex = ref('#1d4ed8')
const previewLang = ref<'vi' | 'en'>(isVi.value ? 'vi' : 'en')
const aiApplied = ref(true)

watch(isVi, (vi) => {
  previewLang.value = vi ? 'vi' : 'en'
})

const swatches = [
  { hex: '#1d4ed8', label: 'Cobalt' },
  { hex: '#047857', label: 'Emerald' },
  { hex: '#18181b', label: 'Ink' },
  { hex: '#4338ca', label: 'Indigo' },
] as const

const displayHandle = computed(() => {
  const clean = props.handle.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
  return clean || 'minh-nguyen'
})

const formattedName = computed(() => {
  if (!props.handle.trim()) {
    return previewLang.value === 'vi' ? 'Nguyễn Đức Minh' : 'Minh Nguyen'
  }
  const parts = displayHandle.value
    .split(/[-_]+/)
    .filter(Boolean)
    .slice(0, 3)
  if (!parts.length) return 'Minh Nguyen'
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ')
})

const initials = computed(() => {
  const parts = formattedName.value.split(' ').filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase()
  }
  return formattedName.value.slice(0, 2).toUpperCase()
})

const modeTabs = computed(() => [
  { id: 'editor' as const, label: isVi.value ? 'Editor' : 'Editor', icon: Pencil },
  { id: 'ai' as const, label: 'AI Copilot', icon: Sparkles },
  { id: 'bilingual' as const, label: 'VI / EN', icon: Languages },
  { id: 'pdf' as const, label: 'PDF A4', icon: FileDown },
])

function selectMode(mode: StudioMode) {
  activeMode.value = mode
  if (mode === 'bilingual') {
    previewLang.value = previewLang.value === 'vi' ? 'en' : 'vi'
  } else if (mode === 'ai') {
    aiApplied.value = true
  }
}

const cvCopy = computed(() => {
  const vi = previewLang.value === 'vi'
  return {
    role: vi ? 'Kỹ sư Fullstack · Vue & Spring Boot' : 'Fullstack Engineer · Vue & Spring Boot',
    location: vi ? 'TP. Hồ Chí Minh · Sẵn sàng nhận việc' : 'Ho Chi Minh City · Open to work',
    skillsTitle: vi ? 'Kỹ năng cốt lõi' : 'Core Stack',
    expTitle: vi ? 'Kinh nghiệm nổi bật' : 'Selected Experience',
    projTitle: vi ? 'Dự án tiêu biểu' : 'Featured Project',
    jobTitle: vi ? 'Frontend Lead · FinTech Studio' : 'Frontend Lead · FinTech Studio',
    jobTime: vi ? '2024 — Hiện tại' : '2024 — Present',
    bulletPlain: vi
      ? 'Xây dựng hệ thống giao diện thanh toán mới cho ứng dụng web.'
      : 'Built the new checkout interface for the web application.',
    bulletEnhanced: vi
      ? 'Thiết kế lại luồng thanh toán Vue 3 + TypeScript, giảm 38% thời gian hoàn tất đơn hàng cho 120K+ người dùng/tháng.'
      : 'Re-architected the Vue 3 + TypeScript checkout flow, cutting completion time by 38% across 120K+ monthly users.',
    bullet2: vi
      ? 'Chuẩn hóa Design System 40+ component và xuất báo cáo PDF tự động.'
      : 'Standardized a 40+ component Design System with automated PDF exports.',
    projectDesc: vi
      ? 'Trình tạo CV trực quan & AI Copilot hỗ trợ song ngữ và xuất PDF A4 giữ nguyên link.'
      : 'Visual CV builder & AI Copilot with bilingual switching and clickable-link A4 PDF export.',
  }
})
</script>

<template>
  <div class="relative mx-auto w-full max-w-2xl">
    <!-- Ambient studio glow -->
    <div
      class="pointer-events-none absolute -inset-4 -z-10 rounded-[2rem] opacity-70 blur-2xl"
      :style="{ background: `radial-gradient(circle at 70% 25%, ${accentHex}22, transparent 60%)` }"
    />

    <!-- Studio Window Card -->
    <div class="overflow-hidden rounded-2xl border border-stone-200/90 bg-white/95 shadow-[0_24px_65px_-22px_rgba(15,23,42,0.18)] backdrop-blur-sm">
      <!-- Top Browser / Studio Chrome -->
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 bg-stone-50/90 px-3.5 py-2.5">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
            <span class="h-2.5 w-2.5 rounded-full bg-stone-300" />
            <span class="h-2.5 w-2.5 rounded-full bg-stone-300" />
            <span class="h-2.5 w-2.5 rounded-full bg-stone-300" />
          </div>

          <div class="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-600 shadow-2xs">
            <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
            <span class="truncate">/@<strong class="font-semibold text-zinc-950">{{ displayHandle }}</strong></span>
          </div>
        </div>

        <!-- Interactive Mode Switcher -->
        <div class="flex flex-wrap items-center gap-1 rounded-xl border border-stone-200/80 bg-white p-0.5">
          <button
            v-for="tab in modeTabs"
            :key="tab.id"
            type="button"
            class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all"
            :class="
              activeMode === tab.id
                ? 'bg-zinc-900 text-white shadow-2xs'
                : 'text-zinc-600 hover:bg-stone-100 hover:text-zinc-950'
            "
            @click="selectMode(tab.id)"
          >
            <component :is="tab.icon" class="size-3" />
            <span>{{ tab.label }}</span>
          </button>
        </div>
      </div>

      <!-- Contextual Studio Sub-bar -->
      <div
        v-if="activeMode === 'editor' || activeMode === 'ai'"
        class="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 bg-white px-3.5 py-2 text-[11px] text-zinc-600"
      >
        <div class="flex items-center gap-1">
          <span class="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700">H1</span>
          <span class="inline-flex h-5 w-5 items-center justify-center rounded border border-stone-200 bg-stone-50 text-zinc-700">
            <Bold class="size-3" />
          </span>
          <span class="inline-flex h-5 w-5 items-center justify-center rounded border border-stone-200 bg-stone-50 text-zinc-700">
            <Italic class="size-3" />
          </span>
          <span class="mx-1 h-3.5 w-px bg-stone-200" />
          <span class="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
            <Table2 class="size-3" />
            <span>{{ isVi ? 'Bảng' : 'Table' }}</span>
          </span>
          <span class="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
            <Columns2 class="size-3" />
            <span>{{ isVi ? '2 Cột' : '2 Cols' }}</span>
          </span>
        </div>

        <div class="flex items-center gap-1.5">
          <span class="hidden text-[10px] font-medium text-zinc-400 sm:inline">
            {{ isVi ? 'Màu nhấn:' : 'Accent:' }}
          </span>
          <button
            v-for="sw in swatches"
            :key="sw.hex"
            type="button"
            :aria-label="sw.label"
            class="h-4 w-4 rounded-full transition-transform hover:scale-110"
            :class="accentHex === sw.hex ? 'ring-2 ring-zinc-900 ring-offset-1' : 'opacity-80'"
            :style="{ backgroundColor: sw.hex }"
            @click="accentHex = sw.hex"
          />
        </div>
      </div>

      <!-- Bilingual Mode Bar -->
      <div
        v-else-if="activeMode === 'bilingual'"
        class="flex items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/70 px-3.5 py-2 text-[11px]"
      >
        <div class="flex items-center gap-1.5 font-medium text-blue-900">
          <Languages class="size-3.5 text-blue-700" />
          <span>{{ isVi ? 'Chuyển đổi nội dung song ngữ tức thì' : 'Instant bilingual CV switching' }}</span>
        </div>
        <div class="inline-flex rounded-lg border border-blue-200 bg-white p-0.5">
          <button
            type="button"
            class="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold transition-colors"
            :class="previewLang === 'vi' ? 'bg-blue-700 text-white' : 'text-zinc-600 hover:text-zinc-900'"
            @click="previewLang = 'vi'"
          >
            VI
          </button>
          <button
            type="button"
            class="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold transition-colors"
            :class="previewLang === 'en' ? 'bg-blue-700 text-white' : 'text-zinc-600 hover:text-zinc-900'"
            @click="previewLang = 'en'"
          >
            EN
          </button>
        </div>
      </div>

      <!-- PDF A4 Mode Bar -->
      <div
        v-else
        class="flex items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/70 px-3.5 py-2 text-[11px]"
      >
        <div class="flex items-center gap-1.5 font-medium text-emerald-950">
          <FileDown class="size-3.5 text-emerald-700" />
          <span>{{ isVi ? 'Chuẩn khổ A4 (210 × 297 mm) · Giữ link bấm được' : 'A4 Print Sheet (210 × 297 mm) · Clickable links preserved' }}</span>
        </div>
        <span class="rounded-full bg-emerald-600/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
          {{ isVi ? 'Sẵn sàng xuất PDF' : 'PDF Ready' }}
        </span>
      </div>

      <!-- Paper Desk Canvas -->
      <div class="relative bg-[#f4f1ea] p-3.5 sm:p-5">
        <!-- Miniature A4 Paper Sheet -->
        <div
          class="relative rounded-xl border bg-white p-4 shadow-sm transition-all sm:p-5"
          :class="activeMode === 'pdf' ? 'border-emerald-300/90 ring-2 ring-emerald-500/15' : 'border-stone-200/90'"
        >
          <!-- A4 Corner Badge when in PDF Mode -->
          <div
            v-if="activeMode === 'pdf'"
            class="mb-3 flex items-center justify-between border-b border-dashed border-emerald-200 pb-2 font-mono text-[10px] text-emerald-800"
          >
            <span>PAGE 1 / 1 · A4 PORTRAIT</span>
            <span class="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-semibold">
              <Check class="size-2.5" /> {{ isVi ? 'Text & Link Vector' : 'Vector Text & Links' }}
            </span>
          </div>

          <!-- CV Header -->
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3.5">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs transition-colors"
                :style="{ backgroundColor: accentHex }"
              >
                {{ initials }}
              </div>
              <div class="min-w-0">
                <h3 class="truncate text-sm font-extrabold tracking-tight text-zinc-950 sm:text-base">
                  {{ formattedName }}
                </h3>
                <p class="truncate text-xs font-semibold transition-colors" :style="{ color: accentHex }">
                  {{ cvCopy.role }}
                </p>
                <p class="mt-0.5 text-[11px] text-zinc-500">{{ cvCopy.location }}</p>
              </div>
            </div>

            <div class="flex flex-col items-end gap-1 text-[10px] font-mono">
              <span
                class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition-colors"
                :class="activeMode === 'pdf' ? 'border-emerald-300 bg-emerald-50 text-emerald-800 underline underline-offset-2' : 'border-stone-200 bg-stone-50 text-zinc-700'"
              >
                <span>github.com/{{ displayHandle }}</span>
                <ExternalLink class="size-2.5" />
              </span>
              <span class="text-zinc-400">hello@{{ displayHandle }}.dev</span>
            </div>
          </div>

          <!-- 2-Column Body inside the A4 Sheet -->
          <div class="mt-3.5 grid gap-4 sm:grid-cols-12">
            <!-- Sidebar Column -->
            <div class="space-y-3 sm:col-span-4">
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {{ cvCopy.skillsTitle }}
                </p>
                <div class="mt-1.5 flex flex-wrap gap-1">
                  <span
                    v-for="skill in ['Vue 3', 'TypeScript', 'Java 21', 'PostgreSQL', 'Tailwind']"
                    :key="skill"
                    class="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium"
                    :style="{ backgroundColor: `${accentHex}12`, color: accentHex }"
                  >
                    {{ skill }}
                  </span>
                </div>
              </div>

              <div class="rounded-lg border border-stone-100 bg-stone-50/80 p-2.5">
                <p class="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {{ cvCopy.projTitle }}
                </p>
                <p class="mt-1 text-[11px] font-bold text-zinc-900">CV Studio</p>
                <p class="mt-0.5 text-[10px] leading-relaxed text-zinc-600">
                  {{ cvCopy.projectDesc }}
                </p>
              </div>
            </div>

            <!-- Main Experience Column -->
            <div class="space-y-2.5 sm:col-span-8">
              <div class="flex items-center justify-between">
                <p class="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {{ cvCopy.expTitle }}
                </p>
                <span class="font-mono text-[10px] text-zinc-400">{{ cvCopy.jobTime }}</span>
              </div>

              <div class="space-y-2">
                <p class="text-xs font-bold text-zinc-900">{{ cvCopy.jobTitle }}</p>
                <ul class="space-y-1.5 text-[11px] leading-relaxed text-zinc-700">
                  <li
                    class="rounded-md px-2 py-1 transition-all"
                    :class="
                      activeMode === 'ai' && aiApplied
                        ? 'border border-blue-200/80 bg-blue-50/70 text-zinc-900'
                        : 'bg-transparent px-0 py-0'
                    "
                  >
                    <span class="mr-1.5 font-bold" :style="{ color: accentHex }">•</span>
                    <span>{{ activeMode === 'ai' && !aiApplied ? cvCopy.bulletPlain : cvCopy.bulletEnhanced }}</span>
                  </li>
                  <li class="flex items-start gap-1.5">
                    <span class="font-bold" :style="{ color: accentHex }">•</span>
                    <span>{{ cvCopy.bullet2 }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <!-- Interactive AI Copilot Card (visible in AI mode) -->
          <div
            v-if="activeMode === 'ai'"
            class="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50/90 to-indigo-50/70 p-2.5 text-[11px]"
          >
            <div class="flex items-center gap-2 min-w-0">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
                <Sparkles class="size-3.5" />
              </span>
              <div class="min-w-0">
                <p class="truncate font-semibold text-zinc-900">
                  {{
                    aiApplied
                      ? (isVi ? 'AI đã viết lại bullet kèm số liệu tác động' : 'AI rewrote bullet with quantified impact')
                      : (isVi ? 'Đang hiển thị bản nháp gốc' : 'Showing original draft')
                  }}
                </p>
                <p class="truncate text-[10px] text-zinc-600">
                  {{ isVi ? 'Thử bấm Hoàn tác / Áp dụng để xem thay đổi' : 'Toggle Undo / Apply to compare' }}
                </p>
              </div>
            </div>

            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors"
              :class="
                aiApplied
                  ? 'border-stone-200 bg-white text-zinc-700 hover:bg-stone-50'
                  : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
              "
              @click="aiApplied = !aiApplied"
            >
              <RotateCcw v-if="aiApplied" class="size-3" />
              <Check v-else class="size-3" />
              <span>
                {{ aiApplied ? (isVi ? 'Hoàn tác' : 'Undo') : (isVi ? 'Áp dụng AI' : 'Apply AI') }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
