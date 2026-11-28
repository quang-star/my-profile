<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Languages, LogIn, LogOut, ShieldAlert, SlidersHorizontal, Wrench } from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'

const route = useRoute()
const { isVi, locale, toggleLocale } = useI18n()
const { isAuthenticated, isSuperAdmin, user, logout } = useAuth()
const { featureFlags, isMaintenanceActiveForVisitor } = useFeatureFlags()

const isAuthBypassRoute = computed(
  () => route.path === '/login' || route.path === '/reset-password',
)

const shouldBlockView = computed(
  () => isMaintenanceActiveForVisitor.value && !isAuthBypassRoute.value,
)

const maintenanceText = computed(() => {
  const custom = featureFlags.value.maintenanceMessage.trim()
  if (custom) return custom
  return isVi.value
    ? 'Hệ thống đang tạm bảo trì để nâng cấp tính năng. Vui lòng quay lại sau ít phút.'
    : 'We are currently performing scheduled maintenance. Please check back shortly.'
})
</script>

<template>
  <div
    v-if="featureFlags.maintenanceMode && isSuperAdmin"
    class="no-print sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950"
  >
    <div class="flex items-center gap-2 font-semibold">
      <ShieldAlert class="size-4 shrink-0 text-amber-700" />
      <span>
        {{
          isVi
            ? 'Chế độ Bảo trì đang BẬT — Chỉ Super Admin mới có thể truy cập hệ thống.'
            : 'Maintenance Mode is ON — Only Super Admins can access the app.'
        }}
      </span>
    </div>
    <RouterLink
      to="/admin?tab=features"
      class="inline-flex items-center gap-1 rounded-lg bg-amber-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
    >
      <SlidersHorizontal class="size-3" />
      <span>{{ isVi ? 'Tắt trong Admin' : 'Manage in Admin' }}</span>
    </RouterLink>
  </div>

  <div
    v-if="shouldBlockView"
    class="flex min-h-screen flex-col items-center justify-center bg-[#faf9f6] px-4 py-12 text-zinc-900"
  >
    <div class="w-full max-w-md rounded-3xl border border-stone-200/90 bg-white p-8 text-center shadow-lg">
      <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
        <Wrench class="size-6" />
      </div>

      <p class="mt-5 font-mono text-[11px] font-bold uppercase tracking-widest text-amber-700">
        {{ isVi ? 'BẢO TRÌ HỆ THỐNG' : 'MAINTENANCE' }}
      </p>

      <h1 class="mt-2 text-2xl font-extrabold tracking-tight text-zinc-950">
        {{ isVi ? 'Hệ thống đang bảo trì' : 'Under Maintenance' }}
      </h1>

      <p class="mt-3 text-sm leading-relaxed text-zinc-600">
        {{ maintenanceText }}
      </p>

      <div class="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 font-mono text-xs font-semibold text-zinc-700 hover:bg-stone-50"
          @click="toggleLocale"
        >
          <Languages class="size-3.5 text-zinc-500" />
          <span>{{ locale.toUpperCase() }}</span>
        </button>

        <button
          v-if="isAuthenticated && user"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          @click="logout()"
        >
          <LogOut class="size-3.5" />
          <span>{{ isVi ? `Đăng xuất (@${user.username})` : `Sign out (@${user.username})` }}</span>
        </button>

        <RouterLink
          v-else
          to="/login"
          class="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
        >
          <LogIn class="size-3.5" />
          <span>{{ isVi ? 'Đăng nhập Quản trị' : 'Admin Sign in' }}</span>
        </RouterLink>
      </div>
    </div>
  </div>

  <slot v-else />
</template>
