<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Lock, Send } from '@lucide/vue'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { useNodes } from '@/composables/useNodes'
import { pageApi } from '@/services/pageApi'

const props = defineProps<{
  accentColor?: string
  editMode: boolean
  pageId?: string
}>()

const { isVi } = useI18n()
const { currentPageId } = useNodes()
const { isLocked } = useFeatureFlags()
const contactLocked = computed(() => isLocked('publicContactEnabled'))

const contactForm = reactive({
  name: '',
  email: '',
  subject: '',
  message: '',
  website: '',
})
const contactSending = ref(false)
const contactStatus = ref<'idle' | 'sent' | 'error'>('idle')
const contactError = ref('')

async function submitContactForm() {
  if (props.editMode) return
  if (!contactForm.name.trim() || !contactForm.email.trim() || !contactForm.message.trim()) return
  const targetPageId = props.pageId || currentPageId.value
  if (!targetPageId) return
  contactSending.value = true
  contactStatus.value = 'idle'
  contactError.value = ''
  try {
    await pageApi.submitPageContact(targetPageId, {
      name: contactForm.name.trim(),
      email: contactForm.email.trim(),
      subject: contactForm.subject.trim() || 'Portfolio Contact',
      message: contactForm.message.trim(),
      website: contactForm.website,
    })
    contactStatus.value = 'sent'
    contactForm.name = ''
    contactForm.email = ''
    contactForm.subject = ''
    contactForm.message = ''
    contactForm.website = ''
  } catch (err) {
    contactStatus.value = 'error'
    contactError.value = err instanceof Error ? err.message : 'Failed to send'
  } finally {
    contactSending.value = false
  }
}
</script>

<template>
  <div
    v-if="contactLocked && !editMode"
    class="mt-2 flex items-center justify-between gap-3 rounded-xl border border-dashed border-stone-300 bg-stone-50/80 px-4 py-4 text-xs text-zinc-600"
  >
    <div class="flex items-center gap-2 font-medium">
      <Lock class="size-4 shrink-0 text-amber-700" />
      <span>
        {{
          isVi
            ? 'Biểu mẫu liên hệ hiện đang tạm khóa bởi quản trị viên.'
            : 'Contact form is temporarily disabled by an administrator.'
        }}
      </span>
    </div>
    <span class="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
      Coming soon
    </span>
  </div>

  <form
    v-else
    class="relative mt-2 space-y-3"
    :class="editMode ? 'pointer-events-none select-none' : ''"
    @submit.prevent="submitContactForm"
  >
    <div class="absolute -left-[9999px] h-px w-px overflow-hidden opacity-0" aria-hidden="true">
      <label>
        Website
        <input v-model="contactForm.website" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />
      </label>
    </div>
    <div class="grid gap-3 sm:grid-cols-2">
      <input
        v-model="contactForm.name"
        type="text"
        required
        :tabindex="editMode ? -1 : undefined"
        :placeholder="isVi ? 'Tên của bạn' : 'Your name'"
        class="rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
      />
      <input
        v-model="contactForm.email"
        type="email"
        required
        :tabindex="editMode ? -1 : undefined"
        placeholder="Email"
        class="rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
      />
    </div>
    <input
      v-model="contactForm.subject"
      type="text"
      :tabindex="editMode ? -1 : undefined"
      :placeholder="isVi ? 'Tiêu đề' : 'Subject'"
      class="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
    />
    <textarea
      v-model="contactForm.message"
      rows="3"
      required
      :tabindex="editMode ? -1 : undefined"
      :placeholder="isVi ? 'Nội dung tin nhắn...' : 'Your message...'"
      class="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
    />
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        :disabled="contactSending"
        :tabindex="editMode ? -1 : undefined"
        class="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        :style="{ backgroundColor: accentColor || '#047857' }"
      >
        <Send class="h-4 w-4" />
        <span>{{ contactSending ? (isVi ? 'Đang gửi...' : 'Sending...') : (isVi ? 'Gửi tin nhắn' : 'Send message') }}</span>
      </button>
      <span v-if="contactStatus === 'sent'" class="text-xs font-semibold text-blue-600">
        {{ isVi ? 'Đã gửi tin nhắn thành công!' : 'Message sent successfully!' }}
      </span>
      <span v-if="contactStatus === 'error'" class="text-xs font-semibold text-rose-600">
        {{ contactError }}
      </span>
    </div>
  </form>
</template>
