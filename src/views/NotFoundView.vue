<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ArrowLeft, Compass, LayoutDashboard } from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useI18n } from '@/composables/useI18n'

const { isVi } = useI18n()
const { isAuthenticated, user } = useAuth()
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-[#f6f4ef] px-4 text-zinc-900">
    <div class="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
      <div class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-700">
        <Compass class="size-6" />
      </div>
      <p class="font-mono text-xs font-bold uppercase tracking-widest text-blue-700">404</p>
      <h1 class="mt-1 text-xl font-bold text-zinc-950">
        {{ isVi ? 'Không tìm thấy đường dẫn này' : 'Page not found' }}
      </h1>
      <p class="mt-2 text-xs leading-relaxed text-zinc-500">
        {{
          isVi
            ? 'Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi.'
            : 'The URL you requested does not exist or may have been moved.'
        }}
      </p>
      <div class="mt-6 flex flex-wrap justify-center gap-2">
        <RouterLink
          to="/"
          class="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
        >
          <ArrowLeft class="size-3.5" />
          <span>{{ isVi ? 'Về trang chủ' : 'Go home' }}</span>
        </RouterLink>
        <RouterLink
          v-if="isAuthenticated && user?.username"
          :to="`/@${user.username}/edit`"
          class="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
        >
          <LayoutDashboard class="size-3.5" />
          <span>{{ isVi ? 'CV của tôi' : 'My CVs' }}</span>
        </RouterLink>
      </div>
    </div>
  </div>
</template>
