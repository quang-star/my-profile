<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { JSONContent } from '@tiptap/core'
import { Check, Loader2, MessageSquarePlus, RotateCcw, Send, Sparkles, X } from '@lucide/vue'
import { useI18n } from '@/composables/useI18n'
import { aiApi, type AiChatMessage } from '@/services/aiApi'
import type { PageTheme } from '@/types/saas'
import { formatApiError } from '@/utils/apiErrors'

interface StoredChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  action?: 'chat' | 'apply'
  applied?: boolean
  metaSummary?: string
  error?: string
  // Kept only in runtime memory (never saved to localStorage) so user can Re-apply during active session
  docSnapshot?: JSONContent
  themeSnapshot?: Partial<PageTheme>
}

const props = defineProps<{
  pageId: string
  currentDoc: JSONContent
  currentTheme: PageTheme
  currentLocale: 'vi' | 'en'
  canUndoAi: boolean
}>()

const emit = defineEmits<{
  close: []
  apply: [
    payload: {
      doc: JSONContent
      themePatch?: Partial<PageTheme>
      targetLocale?: 'vi' | 'en'
    },
  ]
  'undo-last': []
}>()

const { isVi } = useI18n()

const autoApply = ref(true)
const promptText = ref('')
const busy = ref(false)
const streamChars = ref(0)
const aiAvailable = ref(true)
const messages = ref<StoredChatMessage[]>([])
const feedRef = ref<HTMLElement | null>(null)

function storageKey(id: string): string {
  return `cv_ai_chat_v1_${id || 'default'}`
}

function loadSession(id: string) {
  try {
    const raw = localStorage.getItem(storageKey(id))
    if (!raw) {
      messages.value = []
      return
    }
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      messages.value = parsed
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-24)
    } else {
      messages.value = []
    }
  } catch {
    messages.value = []
  }
}

function saveSession(id: string) {
  try {
    const compact = messages.value
      .filter((m) => !m.error && m.content.trim())
      .slice(-24)
      .map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        action: m.action,
        applied: m.applied,
        metaSummary: m.metaSummary,
      }))
    localStorage.setItem(storageKey(id), JSON.stringify(compact))
  } catch {
    // ignore storage quota errors
  }
}

function scrollToBottom() {
  void nextTick(() => {
    if (feedRef.value) {
      feedRef.value.scrollTop = feedRef.value.scrollHeight
    }
  })
}

watch(
  () => props.pageId,
  (id) => {
    loadSession(id)
    scrollToBottom()
  },
  { immediate: true },
)

onMounted(async () => {
  try {
    const status = await aiApi.getStatus()
    aiAvailable.value = status.available
  } catch {
    aiAvailable.value = false
  }
  scrollToBottom()
})

const STARTER_PROMPTS = computed(() =>
  isVi.value
    ? [
        'Đánh giá giúp mình CV này cần sửa gì để nổi bật hơn? Chỉ góp ý thôi nhé.',
        'Đổi sang bố cục 2 cột hiện đại (trái nhỏ, phải rộng) mà giữ nguyên toàn bộ thông tin.',
        'Chuốt lại câu chữ phần Summary & Projects cho súc tích, chuyên nghiệp hơn.',
        'Tạo mới hoàn toàn một Portfolio Web hiện đại cho Full-stack Developer.',
      ]
    : [
        'Review this CV and tell me what to improve — feedback only first.',
        'Switch to a clean 2-column layout (34% / 66%) while keeping all my details.',
        'Polish bullet points across Summary & Projects to sound more impact-driven.',
        'Build a brand-new modern Web Portfolio from scratch.',
      ],
)

function startNewSession() {
  if (busy.value) return
  messages.value = []
  try {
    localStorage.removeItem(storageKey(props.pageId))
  } catch {
    // ignore
  }
}

async function runChat() {
  if (busy.value || !aiAvailable.value) return
  const cleanPrompt = promptText.value.trim()
  if (!cleanPrompt) return

  // Collect text-only history BEFORE appending latest user message
  const historyPayload: AiChatMessage[] = messages.value
    .filter((m) => !m.error && m.content.trim())
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content }))

  messages.value.push({
    id: Date.now(),
    role: 'user',
    content: cleanPrompt,
  })
  promptText.value = ''
  busy.value = true
  streamChars.value = 0
  scrollToBottom()

  try {
    const res = await aiApi.buildPage(
      {
        prompt: cleanPrompt,
        mode: 'auto',
        pageType: 'auto',
        language: props.currentLocale,
        currentDoc: props.currentDoc,
        currentTheme: props.currentTheme,
        history: historyPayload,
      },
      (progress) => {
        streamChars.value = progress.chars
      },
    )

    const hasDoc = res.action === 'apply' && res.doc && Array.isArray(res.doc.content)
    const msg: StoredChatMessage = {
      id: Date.now() + 1,
      role: 'assistant',
      content: res.reply,
      action: hasDoc ? 'apply' : 'chat',
      applied: false,
      docSnapshot: hasDoc ? res.doc! : undefined,
      themeSnapshot: hasDoc ? res.theme : undefined,
      metaSummary: hasDoc
        ? `${res.theme?.pageLayout || 'a4'} · ${res.theme?.fontFamily || 'inter'} · ${res.doc?.content?.length || 0} khối`
        : undefined,
    }

    if (hasDoc && autoApply.value && res.doc) {
      emit('apply', {
        doc: res.doc,
        themePatch: res.theme,
        targetLocale: props.currentLocale,
      })
      msg.applied = true
    }

    messages.value.push(msg)
    saveSession(props.pageId)
  } catch (err) {
    messages.value.push({
      id: Date.now() + 1,
      role: 'assistant',
      content: '',
      error: formatApiError(err, isVi.value, 'AI chưa phản hồi được. Vui lòng thử lại.', 'AI request failed.'),
    })
  } finally {
    busy.value = false
    streamChars.value = 0
    scrollToBottom()
  }
}

function applyMessageResult(msg: StoredChatMessage) {
  if (!msg.docSnapshot) return
  emit('apply', {
    doc: msg.docSnapshot,
    themePatch: msg.themeSnapshot,
    targetLocale: props.currentLocale,
  })
  msg.applied = true
  saveSession(props.pageId)
}
</script>

<template>
  <aside
    class="cv-ai-sidebar no-print flex w-[344px] shrink-0 flex-col border-l border-zinc-200 bg-white/95 backdrop-blur-sm"
    data-editor-control
    :aria-label="isVi ? 'Trợ lý AI' : 'AI Copilot'"
  >
    <!-- Header -->
    <div class="flex items-center justify-between gap-2 border-b border-zinc-200 px-3.5 py-2.5">
      <div class="flex min-w-0 items-center gap-2">
        <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs">
          <Sparkles class="size-3.5" />
        </div>
        <div class="min-w-0">
          <h2 class="truncate text-xs font-bold text-zinc-900">
            {{ isVi ? 'Trợ lý AI' : 'AI Copilot' }}
          </h2>
          <p class="truncate text-[10px] text-zinc-500">
            {{ isVi ? 'Session theo trang' : 'Page session' }}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <button
          v-if="canUndoAi"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800 hover:bg-amber-100"
          :title="isVi ? 'Hoàn tác về bản ngay trước khi AI sửa' : 'Undo last AI edit'"
          @click="emit('undo-last')"
        >
          <RotateCcw class="size-3" />
          <span>{{ isVi ? 'Hoàn tác' : 'Undo' }}</span>
        </button>
        <button
          v-if="messages.length > 0"
          type="button"
          class="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          :title="isVi ? 'Bắt đầu phiên chat mới' : 'New chat session'"
          :disabled="busy"
          @click="startNewSession"
        >
          <MessageSquarePlus class="size-3.5" />
        </button>
        <button
          type="button"
          class="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          :title="isVi ? 'Đóng khung AI' : 'Close AI panel'"
          @click="emit('close')"
        >
          <X class="size-4" />
        </button>
      </div>
    </div>

    <!-- Scrollable Chat Feed -->
    <div ref="feedRef" class="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
      <div
        v-if="!aiAvailable"
        class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800"
      >
        {{ isVi ? 'AI Router chưa bật hoặc chưa cấu hình API key trong /admin.' : 'AI Router is disabled or missing key in /admin.' }}
      </div>

      <template v-if="messages.length === 0">
        <div class="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/80 p-3 text-[11px] leading-relaxed text-zinc-600">
          {{
            isVi
              ? 'Chat tự nhiên như ChatGPT: hỏi góp ý thì AI chỉ trả lời tư vấn (không đụng CV); bảo sửa hoặc tạo mới thì AI tự cập nhật trực tiếp trang bên cạnh.'
              : 'Chat naturally: ask for advice and AI replies without editing; ask to edit or build and AI updates the canvas.'
          }}
        </div>

        <div class="space-y-1.5">
          <span class="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            {{ isVi ? 'Thử hỏi hoặc nhờ AI' : 'Try asking' }}
          </span>
          <button
            v-for="(s, idx) in STARTER_PROMPTS"
            :key="idx"
            type="button"
            class="block w-full rounded-xl border border-zinc-200 bg-white p-2.5 text-left text-[11px] leading-snug text-zinc-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40"
            @click="promptText = s"
          >
            {{ s }}
          </button>
        </div>
      </template>

      <!-- Conversation History -->
      <div v-for="m in messages" :key="m.id" class="flex flex-col">
        <!-- User bubble -->
        <div
          v-if="m.role === 'user'"
          class="ml-8 self-end rounded-2xl rounded-tr-sm bg-zinc-900 px-3 py-2 text-[11px] leading-relaxed text-white"
        >
          {{ m.content }}
        </div>

        <!-- Error bubble -->
        <div
          v-else-if="m.error"
          class="mr-6 rounded-2xl rounded-tl-sm border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700"
        >
          {{ m.error }}
        </div>

        <!-- Assistant bubble -->
        <div
          v-else
          class="mr-4 space-y-2 self-start rounded-2xl rounded-tl-sm border px-3 py-2.5 text-[11px] leading-relaxed text-zinc-800"
          :class="m.action === 'apply' ? 'border-emerald-200 bg-emerald-50/60' : 'border-zinc-200 bg-zinc-50'"
        >
          <p class="whitespace-pre-line">{{ m.content }}</p>

          <div
            v-if="m.action === 'apply'"
            class="flex flex-wrap items-center justify-between gap-1.5 border-t border-emerald-200/70 pt-1.5"
          >
            <span class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800">
              <Check v-if="m.applied" class="size-3 text-emerald-600" />
              <span>{{ m.applied ? (isVi ? 'Đã áp dụng' : 'Applied') : (isVi ? 'Chờ áp dụng' : 'Ready') }}</span>
              <span v-if="m.metaSummary" class="font-mono font-normal text-emerald-700">· {{ m.metaSummary }}</span>
            </span>

            <button
              v-if="m.docSnapshot"
              type="button"
              class="rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors"
              :class="m.applied ? 'border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50' : 'bg-emerald-600 text-white hover:bg-emerald-700'"
              @click="applyMessageResult(m)"
            >
              {{ m.applied ? (isVi ? 'Áp dụng lại' : 'Re-apply') : (isVi ? 'Áp dụng' : 'Apply') }}
            </button>
          </div>
        </div>
      </div>

      <!-- Pending indicator -->
      <div
        v-if="busy"
        class="mr-8 flex items-center gap-2 self-start rounded-2xl rounded-tl-sm border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-600"
      >
        <Loader2 class="size-3.5 animate-spin text-emerald-600" />
        <span>
          {{
            streamChars > 0
              ? (isVi ? `AI đang nhận dữ liệu… (${streamChars} ký tự)` : `Streaming response… (${streamChars} chars)`)
              : (isVi ? 'AI đang suy nghĩ…' : 'Thinking…')
          }}
        </span>
      </div>
    </div>

    <!-- Bottom Sticky Composer -->
    <form
      class="border-t border-zinc-200 bg-zinc-50/90 p-3"
      @submit.prevent="runChat"
    >
      <textarea
        v-model="promptText"
        rows="2"
        class="w-full resize-none rounded-xl border border-zinc-200 bg-white p-2.5 text-xs leading-relaxed text-zinc-900 outline-none focus:border-emerald-500"
        :placeholder="isVi ? 'Hỏi góp ý hoặc nhờ AI sửa CV…' : 'Ask for feedback or request an edit…'"
        @keydown.enter.exact.prevent="runChat"
      />
      <div class="mt-1.5 flex items-center justify-between gap-2">
        <label class="flex cursor-pointer items-center gap-1.5 text-[10px] font-medium text-zinc-600">
          <input
            v-model="autoApply"
            type="checkbox"
            class="rounded border-zinc-300 text-emerald-600"
          />
          <span>{{ isVi ? 'Tự áp dụng khi sửa' : 'Auto-apply edits' }}</span>
        </label>

        <button
          type="submit"
          class="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
          :disabled="busy || !aiAvailable || !promptText.trim()"
        >
          <Loader2 v-if="busy" class="size-3 animate-spin" />
          <Send v-else class="size-3" />
          <span>{{ busy ? (isVi ? 'Đang gửi…' : 'Sending…') : (isVi ? 'Gửi' : 'Send') }}</span>
        </button>
      </div>
    </form>
  </aside>
</template>

<style scoped>
.cv-ai-sidebar {
  position: sticky;
  top: 93px;
  height: calc(100dvh - 93px);
  z-index: 25;
}

@media (max-width: 1279px) {
  .cv-ai-sidebar {
    position: fixed;
    right: 0;
    top: 93px;
    bottom: 0;
    height: auto;
    z-index: 35;
    box-shadow: -12px 0 32px rgba(15, 23, 42, 0.14);
  }
}
</style>
