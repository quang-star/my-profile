<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  Bold,
  Check,
  Columns2,
  ExternalLink,
  FileDown,
  FileText,
  FileUp,
  Italic,
  Languages,
  RotateCcw,
  Sparkles,
  Table2,
  Type,
} from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'

const { isVi } = useI18n()

const miniLang = ref<'vi' | 'en'>(isVi.value ? 'vi' : 'en')

watch(isVi, (vi) => {
  miniLang.value = vi ? 'vi' : 'en'
})
</script>

<template>
  <section id="features" class="scroll-mt-24 space-y-8">
    <div class="max-w-2xl space-y-2.5">
      <p class="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 font-mono text-[11px] font-semibold text-blue-800">
        <Sparkles class="size-3.5" />
        <span>{{ isVi ? 'NĂNG LỰC CỦA STUDIO' : 'STUDIO CAPABILITIES' }}</span>
      </p>
      <h2 class="text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
        {{ isVi ? 'Mọi công cụ để biến kinh nghiệm thành CV sắc nét' : 'Everything you need to craft a standout CV & portfolio' }}
      </h2>
      <p class="text-sm leading-relaxed text-zinc-600">
        {{
          isVi
            ? 'Soạn thảo tự do như tài liệu Word, nâng cấp câu chữ bằng AI Copilot và xuất bản ra web lẫn PDF A4 trong cùng một nơi.'
            : 'Edit freely like a document, refine copy with AI Copilot, and publish to both a personal web link and print-ready A4 PDF.'
        }}
      </p>
    </div>

    <!-- Asymmetric 12-Column Bento Grid -->
    <div class="grid gap-4 lg:grid-cols-12">
      <!-- Card 1: Word-like Document & Layout Editor (7 cols) -->
      <article class="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs transition-all hover:border-blue-200 hover:shadow-md lg:col-span-7">
        <div class="space-y-2">
          <div class="inline-flex items-center gap-1.5 rounded-lg bg-stone-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-zinc-700">
            <Type class="size-3.5 text-blue-700" />
            <span>{{ isVi ? 'Trình soạn thảo tài liệu' : 'Document & Layout Editor' }}</span>
          </div>
          <h3 class="text-lg font-bold text-zinc-950">
            {{ isVi ? 'Soạn như Word, chia cột & bảng kéo thả trực quan' : 'Word-like editing with columns, tables & A4 page control' }}
          </h3>
          <p class="text-xs leading-relaxed text-zinc-600 sm:text-sm">
            {{
              isVi
                ? 'Hỗ trợ rich text, bảng kéo độ rộng cột, thanh kỹ năng, badge, lề trang tùy chỉnh và 3 chế độ khung A4 / Web / Wide.'
                : 'Rich text formatting, resizable tables, skill bars, multi-column blocks, custom margins, and A4 / Web / Wide layout modes.'
            }}
          </p>
        </div>

        <!-- Miniature Word Ribbon + 2-Col / Table Visual -->
        <div class="mt-5 overflow-hidden rounded-xl border border-stone-200 bg-[#f6f4ef] p-3.5">
          <div class="flex flex-wrap items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[10px] text-zinc-600">
            <span class="rounded bg-zinc-900 px-1.5 py-0.5 font-mono font-bold text-white">H1</span>
            <span class="rounded border border-stone-200 px-1.5 py-0.5"><Bold class="size-3" /></span>
            <span class="rounded border border-stone-200 px-1.5 py-0.5"><Italic class="size-3" /></span>
            <span class="mx-0.5 h-3 w-px bg-stone-200" />
            <span class="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">
              <Columns2 class="size-3" /> 2-Col
            </span>
            <span class="inline-flex items-center gap-1 rounded border border-stone-200 px-1.5 py-0.5">
              <Table2 class="size-3" /> Table
            </span>
            <span class="ml-auto hidden font-mono text-[10px] text-zinc-400 sm:inline">A4 · 12mm margin</span>
          </div>

          <div class="mt-2.5 grid gap-2 sm:grid-cols-2">
            <div class="rounded-lg border border-stone-200/90 bg-white p-2.5">
              <div class="flex items-center justify-between text-[10px] font-semibold text-zinc-700">
                <span>Vue 3 / TypeScript</span>
                <span class="font-mono text-blue-700">92%</span>
              </div>
              <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100">
                <div class="h-full w-[92%] rounded-full bg-blue-700" />
              </div>
            </div>
            <div class="rounded-lg border border-stone-200/90 bg-white p-2.5">
              <div class="flex items-center justify-between text-[10px] font-semibold text-zinc-700">
                <span>Spring Boot / SQL</span>
                <span class="font-mono text-emerald-700">85%</span>
              </div>
              <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100">
                <div class="h-full w-[85%] rounded-full bg-emerald-600" />
              </div>
            </div>
          </div>
        </div>
      </article>

      <!-- Card 2: AI Copilot (5 cols) -->
      <article class="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs transition-all hover:border-blue-200 hover:shadow-md lg:col-span-5">
        <div class="space-y-2">
          <div class="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-blue-700">
            <Sparkles class="size-3.5" />
            <span>AI Copilot</span>
          </div>
          <h3 class="text-lg font-bold text-zinc-950">
            {{ isVi ? 'Viết lại câu chữ & đổi bố cục chỉ bằng 1 câu lệnh' : 'Rewrite bullets & refine layout with one prompt' }}
          </h3>
          <p class="text-xs leading-relaxed text-zinc-600 sm:text-sm">
            {{
              isVi
                ? 'Yêu cầu AI tối ưu từ khóa ATS, tóm tắt kinh nghiệm hoặc đổi tông màu trang. Áp dụng thẳng vào CV và hoàn tác bất kỳ lúc nào.'
                : 'Ask AI to quantify achievements, polish ATS keywords, or adjust theme styling—with 1-click apply and instant undo.'
            }}
          </p>
        </div>

        <div class="mt-5 space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-xs">
          <div class="ml-auto max-w-[90%] rounded-xl rounded-tr-xs bg-zinc-900 px-3 py-2 text-[11px] text-white">
            {{ isVi ? '“Viết lại phần kinh nghiệm cho gọn, thêm số liệu tác động.”' : '“Make my experience bullets punchier with clear metrics.”' }}
          </div>
          <div class="rounded-xl rounded-tl-xs border border-blue-200 bg-white p-2.5 shadow-2xs">
            <p class="text-[11px] leading-relaxed text-zinc-700">
              {{ isVi ? 'Đã cập nhật 3 gạch đầu dòng chuẩn ATS và căn lề 2 cột.' : 'Updated 3 ATS-friendly bullets and balanced the 2-column grid.' }}
            </p>
            <div class="mt-2 flex items-center gap-1.5">
              <span class="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <Check class="size-3" /> {{ isVi ? 'Đã áp dụng' : 'Applied' }}
              </span>
              <span class="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-medium text-zinc-600">
                <RotateCcw class="size-3" /> {{ isVi ? 'Hoàn tác' : 'Undo' }}
              </span>
            </div>
          </div>
        </div>
      </article>

      <!-- Card 3: Import CV PDF & HTML (4 cols) -->
      <article class="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs transition-all hover:border-blue-200 hover:shadow-md lg:col-span-4">
        <div class="space-y-2">
          <div class="inline-flex items-center gap-1.5 rounded-lg bg-stone-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-zinc-700">
            <FileUp class="size-3.5 text-blue-700" />
            <span>Import PDF / HTML</span>
          </div>
          <h3 class="text-base font-bold text-zinc-950">
            {{ isVi ? 'Nhập CV cũ từ PDF trong vài giây' : 'Import an existing PDF CV in seconds' }}
          </h3>
          <p class="text-xs leading-relaxed text-zinc-600">
            {{
              isVi
                ? 'Kéo thả file PDF hoặc dán HTML sẵn có — hệ thống bóc tách từng mục để bạn chỉnh sửa ngay.'
                : 'Drop in an existing PDF or paste HTML — automatically parsed into editable document blocks.'
            }}
          </p>
        </div>

        <div class="mt-5 flex items-center justify-between gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-blue-700 shadow-2xs border border-stone-200">
              <FileText class="size-4" />
            </span>
            <div class="min-w-0">
              <p class="truncate font-mono text-[11px] font-semibold text-zinc-800">CV_2026.pdf</p>
              <p class="text-[10px] text-zinc-500">{{ isVi ? 'Tự động chia mục & bảng' : 'Auto-parsed sections' }}</p>
            </div>
          </div>
          <span class="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-700">
            AI + Offline
          </span>
        </div>
      </article>

      <!-- Card 4: Bilingual VI / EN (4 cols, interactive mini toggle) -->
      <article class="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs transition-all hover:border-blue-200 hover:shadow-md lg:col-span-4">
        <div class="space-y-2">
          <div class="inline-flex items-center gap-1.5 rounded-lg bg-stone-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-zinc-700">
            <Languages class="size-3.5 text-blue-700" />
            <span>{{ isVi ? 'Song ngữ VI / EN' : 'Bilingual VI / EN' }}</span>
          </div>
          <h3 class="text-base font-bold text-zinc-950">
            {{ isVi ? 'Một đường dẫn, hai ngôn ngữ hoàn chỉnh' : 'One link, two synced language versions' }}
          </h3>
          <p class="text-xs leading-relaxed text-zinc-600">
            {{
              isVi
                ? 'Soạn và dịch song ngữ tiếng Việt / tiếng Anh trong cùng một trang, chuyển đổi tức thì.'
                : 'Maintain Vietnamese and English versions side-by-side on the same page and switch instantaneously.'
            }}
          </p>
        </div>

        <div class="mt-5 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-zinc-900">
              {{ miniLang === 'vi' ? 'Kỹ sư Phần mềm' : 'Software Engineer' }}
            </span>
            <div class="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
              <button
                type="button"
                class="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold transition-colors"
                :class="miniLang === 'vi' ? 'bg-blue-700 text-white' : 'text-zinc-500 hover:text-zinc-900'"
                @click="miniLang = 'vi'"
              >
                VI
              </button>
              <button
                type="button"
                class="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold transition-colors"
                :class="miniLang === 'en' ? 'bg-blue-700 text-white' : 'text-zinc-500 hover:text-zinc-900'"
                @click="miniLang = 'en'"
              >
                EN
              </button>
            </div>
          </div>
          <p class="mt-1.5 text-[11px] text-zinc-600">
            {{
              miniLang === 'vi'
                ? '3+ năm xây dựng sản phẩm web hiệu năng cao.'
                : '3+ years building high-performance web products.'
            }}
          </p>
        </div>
      </article>

      <!-- Card 5: Clickable A4 PDF Export (4 cols) -->
      <article class="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs transition-all hover:border-blue-200 hover:shadow-md lg:col-span-4">
        <div class="space-y-2">
          <div class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800">
            <FileDown class="size-3.5" />
            <span>{{ isVi ? 'Xuất PDF A4 chuẩn in' : 'Clickable A4 PDF' }}</span>
          </div>
          <h3 class="text-base font-bold text-zinc-950">
            {{ isVi ? 'Xuất PDF A4 nét căng, giữ nguyên link bấm được' : 'Crisp A4 PDF export with clickable links intact' }}
          </h3>
          <p class="text-xs leading-relaxed text-zinc-600">
            {{
              isVi
                ? 'Không vỡ chữ, không mất liên kết GitHub/LinkedIn/Email khi nhà tuyển dụng mở file PDF.'
                : 'Zero blurry screenshots — keeps selectable text and clickable GitHub, portfolio, and email links.'
            }}
          </p>
        </div>

        <div class="mt-5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
          <div class="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-900 underline underline-offset-2">
            <span>github.com/you</span>
            <ExternalLink class="size-3" />
          </div>
          <span class="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800 border border-emerald-200">
            210×297mm
          </span>
        </div>
      </article>
    </div>
  </section>
</template>
