<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from '@/composables/useI18n'
import { parsePageTheme, type TemplateSummary } from '@/types/saas'

const props = withDefaults(
  defineProps<{
    template: TemplateSummary
    compact?: boolean
  }>(),
  {
    compact: false,
  },
)

const { isVi } = useI18n()
const imageFailed = ref(false)
const theme = computed(() => parsePageTheme(props.template.themeJson))

watch(
  () => theme.value.ogImageUrl,
  () => {
    imageFailed.value = false
  },
)

const layoutKind = computed<'ats' | 'design' | 'business' | 'bento'>(() => {
  const hint = (theme.value.previewLayout || theme.value.category || props.template.slug || '').toLowerCase()
  if (hint.includes('ats')) return 'ats'
  if (hint.includes('design')) return 'design'
  if (hint.includes('business') || hint.includes('marketing')) return 'business'
  return 'bento'
})

const accentColor = computed(() => {
  const raw = theme.value.primaryColor?.trim()
  if (raw && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return raw
  switch (layoutKind.value) {
    case 'ats':
      return '#18181b'
    case 'design':
      return '#4338ca'
    case 'business':
      return '#047857'
    default:
      return '#1d4ed8'
  }
})

const categoryBadge = computed(() => {
  switch (layoutKind.value) {
    case 'ats':
      return isVi.value ? 'CV 1 trang ATS' : '1-page ATS'
    case 'design':
      return 'Design'
    case 'business':
      return isVi.value ? 'Kinh doanh' : 'Business'
    default:
      return 'IT / Dev'
  }
})
</script>

<template>
  <div
    class="relative overflow-hidden border border-stone-200/90"
    :class="
      compact
        ? 'h-14 w-20 shrink-0 rounded-lg bg-gradient-to-br from-stone-50 via-white to-blue-50/60'
        : 'aspect-[16/10] w-full rounded-xl bg-gradient-to-b from-stone-100/90 via-stone-100/60 to-stone-200/75 p-3 sm:p-3.5'
    "
  >
    <!-- Subtle studio dot mat for default cards -->
    <div
      v-if="!compact && !(theme.ogImageUrl && !imageFailed)"
      class="pointer-events-none absolute inset-0 opacity-45"
      style="background-image: radial-gradient(#d6d3d1 0.85px, transparent 0.85px); background-size: 10px 10px;"
    />

    <img
      v-if="theme.ogImageUrl && !imageFailed"
      :src="theme.ogImageUrl"
      :alt="template.title"
      class="h-full w-full object-cover transition-transform duration-300"
      :class="!compact ? 'rounded-lg group-hover:scale-[1.02]' : ''"
      loading="lazy"
      @error="imageFailed = true"
    />

    <!-- Compact miniature wireframe (for CreatePageModal list rows) -->
    <div v-else-if="compact" class="flex h-full w-full flex-col justify-between p-1.5">
      <div class="space-y-1 rounded border border-stone-200/80 bg-white p-1">
        <div class="h-1.5 w-10 rounded-full bg-zinc-800" />
        <div class="h-1 w-7 rounded-full opacity-75" :style="{ backgroundColor: accentColor }" />
      </div>
      <div class="grid grid-cols-2 gap-1">
        <div class="h-2.5 rounded border border-stone-200/80 bg-white" />
        <div class="h-2.5 rounded border border-stone-200/80 bg-white" />
      </div>
    </div>

    <!-- Tactile Studio Sheet Miniature -->
    <div
      v-else
      class="relative flex h-full w-full flex-col overflow-hidden rounded-lg border border-stone-200/90 bg-white p-3 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.18)] transition-transform duration-300 group-hover:-translate-y-1"
    >
      <!-- ATS 1-column classic A4 CV -->
      <template v-if="layoutKind === 'ats'">
        <div class="flex items-start justify-between gap-2 pb-1.5" :style="{ borderBottom: `1.5px solid ${accentColor}` }">
          <div class="space-y-1">
            <div class="h-2 w-24 rounded-sm bg-zinc-900" />
            <div class="h-1.5 w-16 rounded-sm opacity-80" :style="{ backgroundColor: accentColor }" />
          </div>
          <div class="space-y-1 text-right">
            <div class="ml-auto h-1 w-14 rounded-full bg-zinc-300" />
            <div class="ml-auto h-1 w-10 rounded-full bg-zinc-300" />
          </div>
        </div>

        <div class="mt-2 grid grid-cols-2 gap-2 border-b border-stone-100 pb-1.5">
          <div class="h-1 w-full rounded-full bg-zinc-200" />
          <div class="h-1 w-4/5 rounded-full bg-zinc-200" />
        </div>

        <div class="mt-2 space-y-1.5">
          <div class="h-1.5 w-14 rounded-sm opacity-85" :style="{ backgroundColor: accentColor }" />
          <div class="space-y-1">
            <div class="flex items-center justify-between gap-2">
              <div class="h-1.5 w-20 rounded-full bg-zinc-700" />
              <div class="h-1 w-8 rounded-full bg-zinc-300" />
            </div>
            <div class="h-1 w-full rounded-full bg-zinc-200" />
            <div class="h-1 w-11/12 rounded-full bg-zinc-200" />
          </div>
          <div class="space-y-1 pt-0.5">
            <div class="flex items-center justify-between gap-2">
              <div class="h-1.5 w-16 rounded-full bg-zinc-700" />
              <div class="h-1 w-9 rounded-full bg-zinc-300" />
            </div>
            <div class="h-1 w-5/6 rounded-full bg-zinc-200" />
          </div>
        </div>
      </template>

      <!-- Design portfolio (Editorial Hero + KPI row + 2 case study cards) -->
      <template v-else-if="layoutKind === 'design'">
        <div class="flex items-center justify-between gap-2 rounded-md border border-stone-100 bg-stone-50/80 p-2">
          <div class="space-y-1">
            <div class="inline-flex h-1.5 w-10 rounded-full opacity-25" :style="{ backgroundColor: accentColor }" />
            <div class="h-2 w-24 rounded-sm bg-zinc-900" />
            <div class="h-1 w-16 rounded-full bg-zinc-400" />
          </div>
          <div
            class="flex h-7 w-11 shrink-0 items-center justify-center rounded-md opacity-90"
            :style="{ backgroundColor: accentColor }"
          >
            <div class="h-2.5 w-5 rounded-xs bg-white/30" />
          </div>
        </div>

        <div class="mt-2 grid grid-cols-3 gap-1.5">
          <div v-for="i in 3" :key="i" class="rounded border border-stone-200/80 bg-white px-1.5 py-1">
            <div class="h-1.5 w-6 rounded-sm" :style="{ backgroundColor: accentColor }" />
            <div class="mt-1 h-1 w-full rounded-full bg-zinc-200" />
          </div>
        </div>

        <div class="mt-2 grid flex-1 grid-cols-2 gap-1.5">
          <div class="flex flex-col justify-between rounded-md border border-stone-200/80 bg-stone-50/50 p-1.5">
            <div class="h-4 w-full rounded-xs opacity-15" :style="{ backgroundColor: accentColor }" />
            <div class="mt-1 space-y-1">
              <div class="h-1.5 w-14 rounded-sm bg-zinc-700" />
              <div class="h-1 w-full rounded-full bg-zinc-200" />
            </div>
          </div>
          <div class="flex flex-col justify-between rounded-md border border-stone-200/80 bg-stone-50/50 p-1.5">
            <div class="h-4 w-full rounded-xs bg-zinc-200/70" />
            <div class="mt-1 space-y-1">
              <div class="h-1.5 w-12 rounded-sm bg-zinc-700" />
              <div class="h-1 w-4/5 rounded-full bg-zinc-200" />
            </div>
          </div>
        </div>
      </template>

      <!-- Business & Growth (Executive header + KPI strip + campaign cards) -->
      <template v-else-if="layoutKind === 'business'">
        <div class="flex items-center justify-between gap-2 border-b border-stone-100 pb-2">
          <div class="space-y-1">
            <div class="h-2 w-24 rounded-sm bg-zinc-900" />
            <div class="h-1.5 w-16 rounded-sm opacity-80" :style="{ backgroundColor: accentColor }" />
          </div>
          <div
            class="h-4 w-12 rounded-full opacity-15"
            :style="{ backgroundColor: accentColor }"
          />
        </div>

        <div class="mt-2 grid grid-cols-4 gap-1">
          <div
            v-for="i in 4"
            :key="i"
            class="rounded border border-stone-200/80 p-1"
            :style="{ backgroundColor: `${accentColor}0d` }"
          >
            <div class="h-1.5 w-5 rounded-sm" :style="{ backgroundColor: accentColor }" />
            <div class="mt-1 h-1 w-full rounded-full bg-zinc-300/80" />
          </div>
        </div>

        <div class="mt-2 grid flex-1 grid-cols-2 gap-1.5">
          <div class="rounded border border-stone-200/80 bg-white p-1.5">
            <div class="h-1.5 w-14 rounded-sm bg-zinc-800" />
            <div class="mt-1.5 h-1 w-full rounded-full bg-zinc-200" />
            <div class="mt-1 h-1 w-4/5 rounded-full bg-zinc-200" />
          </div>
          <div class="rounded border border-stone-200/80 bg-white p-1.5">
            <div class="h-1.5 w-12 rounded-sm bg-zinc-800" />
            <div class="mt-1.5 h-1 w-full rounded-full bg-zinc-200" />
            <div class="mt-1 h-1 w-3/4 rounded-full bg-zinc-200" />
          </div>
        </div>
      </template>

      <!-- Default IT / Dev 2-column Bento CV -->
      <template v-else>
        <div class="grid h-full grid-cols-12 gap-2.5">
          <!-- Left Sidebar -->
          <div class="col-span-4 flex flex-col justify-between rounded-md border border-stone-100 bg-stone-50/80 p-2">
            <div class="space-y-1.5">
              <div
                class="flex h-6 w-6 items-center justify-center rounded-full text-[8px] font-bold text-white"
                :style="{ backgroundColor: accentColor }"
              >
                CV
              </div>
              <div class="h-1.5 w-12 rounded-sm bg-zinc-800" />
              <div class="h-1 w-10 rounded-full bg-zinc-300" />
            </div>

            <div class="space-y-1">
              <div class="h-1 w-8 rounded-full bg-zinc-400" />
              <div class="flex flex-wrap gap-1">
                <span
                  class="h-2 w-7 rounded-sm opacity-20"
                  :style="{ backgroundColor: accentColor }"
                />
                <span
                  class="h-2 w-6 rounded-sm opacity-20"
                  :style="{ backgroundColor: accentColor }"
                />
                <span class="h-2 w-8 rounded-sm bg-zinc-200" />
              </div>
            </div>
          </div>

          <!-- Right Main Content -->
          <div class="col-span-8 flex flex-col justify-between py-0.5">
            <div class="space-y-1 border-b border-stone-100 pb-1.5">
              <div class="flex items-center justify-between gap-2">
                <div class="h-2 w-24 rounded-sm bg-zinc-900" />
                <div class="h-1.5 w-8 rounded-full opacity-25" :style="{ backgroundColor: accentColor }" />
              </div>
              <div class="h-1.5 w-20 rounded-sm" :style="{ backgroundColor: accentColor }" />
            </div>

            <div class="space-y-1 py-1">
              <div class="h-1 w-full rounded-full bg-zinc-200" />
              <div class="h-1 w-5/6 rounded-full bg-zinc-200" />
            </div>

            <div class="grid grid-cols-2 gap-1.5">
              <div class="rounded border border-stone-200/80 bg-white p-1.5">
                <div class="h-1.5 w-10 rounded-sm" :style="{ backgroundColor: accentColor }" />
                <div class="mt-1 h-1 w-full rounded-full bg-zinc-200" />
                <div class="mt-1 h-1 w-2/3 rounded-full bg-zinc-200" />
              </div>
              <div class="rounded border border-stone-200/80 bg-white p-1.5">
                <div class="h-1.5 w-11 rounded-sm bg-zinc-700" />
                <div class="mt-1 h-1 w-full rounded-full bg-zinc-200" />
                <div class="mt-1 h-1 w-3/4 rounded-full bg-zinc-200" />
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>

    <span
      v-if="!compact"
      class="absolute bottom-2.5 right-2.5 rounded-full border border-stone-200/90 bg-white/95 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-zinc-700 shadow-xs backdrop-blur-xs"
    >
      {{ categoryBadge }}
    </span>
  </div>
</template>
