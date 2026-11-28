<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowUp, Sparkles } from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'
import type { PageOwner } from '@/types/saas'

const props = withDefaults(
  defineProps<{
    owner?: PageOwner | null
  }>(),
  {
    owner: null,
  },
)

const { isVi } = useI18n()
const showWatermark = computed(() => props.owner?.role !== 'SUPER_ADMIN')

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <footer class="no-print flex flex-wrap items-center justify-between gap-4 pb-4 pt-2 text-xs text-zinc-500">
    <div class="flex flex-wrap items-center gap-3">
      <span class="font-medium text-zinc-700">{{ owner?.displayName || owner?.username || 'Portfolio Studio' }}</span>
      <RouterLink
        v-if="showWatermark"
        to="/register"
        class="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 transition-colors hover:border-blue-300 hover:text-blue-700"
      >
        <Sparkles class="size-3 text-blue-600" />
        <span>{{ isVi ? 'Tạo trang miễn phí' : 'Create your free page' }}</span>
      </RouterLink>
    </div>

    <a
      href="#"
      class="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-900"
      @click.prevent="scrollToTop"
    >
      <span>{{ isVi ? 'Lên đầu trang' : 'Back to top' }}</span>
      <ArrowUp class="size-3" />
    </a>
  </footer>
</template>
