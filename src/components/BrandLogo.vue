<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg'
  }>(),
  {
    size: 'md',
  },
)

const sizeClass = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'h-7 w-7'
    case 'lg':
      return 'h-10 w-10'
    default:
      return 'h-8 w-8'
  }
})
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center rounded-xl shadow-xs transition-transform duration-200 hover:scale-105"
    :class="sizeClass"
  >
    <svg viewBox="0 0 32 32" fill="none" class="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="brand-logo-grad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#2563eb" />
          <stop offset="100%" stop-color="#3730a3" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#brand-logo-grad)" />
      <rect x="7" y="6.5" width="16.5" height="19" rx="2.5" fill="#ffffff" fill-opacity="0.96" />
      <rect x="9.5" y="9.5" width="5.5" height="5.5" rx="1.2" fill="#1d4ed8" />
      <rect x="16.5" y="10" width="4.5" height="1.8" rx="0.9" fill="#1e293b" />
      <rect x="16.5" y="13" width="3.5" height="1.5" rx="0.75" fill="#93c5fd" />
      <rect x="9.5" y="17" width="11.5" height="1.6" rx="0.8" fill="#cbd5e1" />
      <rect x="9.5" y="20.2" width="8.5" height="1.6" rx="0.8" fill="#cbd5e1" />
      <path
        d="M24.2 3.8L25.05 6.35L27.6 7.2L25.05 8.05L24.2 10.6L23.35 8.05L20.8 7.2L23.35 6.35L24.2 3.8Z"
        fill="#ffffff"
      />
      <path
        d="M24.2 4.6L24.8 6.5L26.7 7.2L24.8 7.9L24.2 9.8L23.6 7.9L21.7 7.2L23.6 6.5L24.2 4.6Z"
        fill="#bfdbfe"
      />
    </svg>
  </span>
</template>
