<script setup lang="ts">
import { computed } from 'vue'
import { FileUp, Share2, Sparkles } from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'

const { isVi } = useI18n()

const steps = computed(() => [
  {
    number: '01',
    icon: FileUp,
    title: isVi.value ? 'Chọn mẫu hoặc Import PDF' : 'Pick a template or Import PDF',
    description: isVi.value
      ? 'Bắt đầu từ thư viện mẫu CV / Portfolio công khai hoặc tải lên file PDF sẵn có để tự động dựng lại cấu trúc.'
      : 'Start from a curated CV & portfolio template, or upload an existing PDF to convert it into editable blocks.',
  },
  {
    number: '02',
    icon: Sparkles,
    title: isVi.value ? 'Soạn như Word & nâng cấp với AI' : 'Edit like Word & polish with AI',
    description: isVi.value
      ? 'Chỉnh sửa trực tiếp trên khổ A4, tùy biến font và màu sắc, dùng AI Copilot viết lại câu chữ và dịch song ngữ VI/EN.'
      : 'Refine typography, columns, and colors right on the A4 sheet, then let AI Copilot sharpen bullets and translate VI/EN.',
  },
  {
    number: '03',
    icon: Share2,
    title: isVi.value ? 'Chia sẻ /@username & Xuất PDF A4' : 'Share /@username & Export A4 PDF',
    description: isVi.value
      ? 'Xuất bản thành đường dẫn cá nhân gọn đẹp để gắn vào LinkedIn, hoặc tải file PDF A4 giữ nguyên liên kết bấm được.'
      : 'Publish to your personal /@username link for recruiters, or download a sharp A4 PDF with clickable links preserved.',
  },
])
</script>

<template>
  <section id="how-it-works" class="scroll-mt-24 space-y-8">
    <div class="flex flex-col justify-between gap-4 md:flex-row md:items-end">
      <div class="max-w-2xl space-y-2">
        <p class="font-mono text-[11px] font-semibold uppercase tracking-widest text-blue-700">
          {{ isVi ? 'QUY TRÌNH 3 BƯỚC' : 'HOW IT WORKS' }}
        </p>
        <h2 class="text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          {{ isVi ? 'Từ bản nháp rời rạc đến trang cá nhân hoàn chỉnh' : 'From rough draft to published portfolio in minutes' }}
        </h2>
      </div>
      <p class="max-w-sm text-xs leading-relaxed text-zinc-600 sm:text-sm">
        {{
          isVi
            ? 'Không cần biết code hay dàn trang phức tạp — mọi thay đổi hiển thị theo thời gian thực.'
            : 'No CSS wrestling or layout headaches — every edit renders live on your page.'
        }}
      </p>
    </div>

    <div class="grid gap-4 md:grid-cols-3">
      <article
        v-for="step in steps"
        :key="step.number"
        class="relative flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs transition-all hover:border-blue-200 hover:shadow-md"
      >
        <div>
          <div class="flex items-center justify-between">
            <span class="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-blue-700">
              <component :is="step.icon" class="size-4" />
            </span>
            <span class="font-mono text-xs font-bold tracking-wider text-zinc-400">
              {{ step.number }}
            </span>
          </div>

          <h3 class="mt-5 text-base font-bold text-zinc-950">
            {{ step.title }}
          </h3>
          <p class="mt-2 text-xs leading-relaxed text-zinc-600 sm:text-sm">
            {{ step.description }}
          </p>
        </div>
      </article>
    </div>
  </section>
</template>
