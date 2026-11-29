<script setup lang="ts">
import { computed, nextTick, reactive, ref, toRef, watch } from 'vue'
import { CheckCircle2, Eye, EyeOff, FolderOpen, KeyRound, Loader2, ShieldCheck, Upload, UserCog, X } from '@lucide/vue'
import MediaLibraryModal from '@/components/pages/MediaLibraryModal.vue'
import { useAuth } from '@/composables/useAuth'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { fileApi } from '@/services/api'
import type { UserProfile } from '@/types/saas'
import { formatApiError } from '@/utils/apiErrors'
import { optimizeImageFile } from '@/utils/imageOptimize'
import { getInitials } from '@/utils/initials'

const props = withDefaults(
  defineProps<{
    open: boolean
    focusUsername?: boolean
  }>(),
  {
    focusUsername: false,
  },
)

const emit = defineEmits<{
  close: []
  updated: [user: UserProfile]
}>()

const { isVi } = useI18n()
const { user, updateProfile, changePassword } = useAuth()
useModalEffects(toRef(props, 'open'), () => emit('close'))

const profileForm = reactive({
  displayName: '',
  username: '',
  avatarUrl: '',
})

const passwordForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
})

const avatarInputRef = ref<HTMLInputElement | null>(null)
const usernameInputRef = ref<HTMLInputElement | null>(null)
const avatarLibraryOpen = ref(false)
const uploadingAvatar = ref(false)
const savingProfile = ref(false)
const savingPassword = ref(false)
const profileError = ref('')
const profileSuccess = ref('')
const passwordError = ref('')
const passwordSuccess = ref('')
const showCurrentPassword = ref(false)
const showNewPassword = ref(false)
const showConfirmPassword = ref(false)

const isGoogleOnlyNoPassword = computed(() => user.value?.hasPassword === false)
const cleanHandlePreview = computed(() => profileForm.username.trim().toLowerCase() || 'username')
const originPreview = computed(() => (typeof window !== 'undefined' ? window.location.origin : ''))

const safeAvatarPreview = computed(() => {
  const raw = profileForm.avatarUrl.trim()
  if (!raw) return ''
  return /^(https?:\/\/|\/api\/files\/)/i.test(raw) ? raw : ''
})

watch(
  () => props.open,
  (open) => {
    if (!open || !user.value) return
    profileForm.displayName = user.value.displayName || ''
    profileForm.username = user.value.username || ''
    profileForm.avatarUrl = user.value.avatarUrl || ''
    passwordForm.currentPassword = ''
    passwordForm.newPassword = ''
    passwordForm.confirmPassword = ''
    profileError.value = ''
    profileSuccess.value = ''
    passwordError.value = ''
    passwordSuccess.value = ''
    showCurrentPassword.value = false
    showNewPassword.value = false
    showConfirmPassword.value = false
    if (props.focusUsername) {
      void nextTick(() => {
        usernameInputRef.value?.focus()
        usernameInputRef.value?.select()
      })
    }
  },
  { immediate: true },
)

function onUsernameInput(event: Event) {
  profileForm.username = (event.target as HTMLInputElement).value
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
}

async function handleAvatarUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  if (!file.type.startsWith('image/')) {
    profileError.value = isVi.value ? 'Vui lòng chọn tệp hình ảnh.' : 'Please select an image file.'
    return
  }

  profileError.value = ''
  profileSuccess.value = ''
  uploadingAvatar.value = true
  try {
    const prepared = await optimizeImageFile(file, 512, 0.85)
    const uploaded = await fileApi.uploadFile(prepared)
    profileForm.avatarUrl = uploaded.url
  } catch (err) {
    profileError.value = err instanceof Error ? err.message : (isVi.value ? 'Tải ảnh thất bại.' : 'Avatar upload failed.')
  } finally {
    uploadingAvatar.value = false
  }
}

async function handleSaveProfile() {
  profileError.value = ''
  profileSuccess.value = ''

  const username = profileForm.username.trim().toLowerCase()
  const displayName = profileForm.displayName.trim()

  if (!displayName) {
    profileError.value = isVi.value ? 'Tên hiển thị không được để trống.' : 'Display name is required.'
    return
  }
  if (!/^[a-z0-9_-]{3,32}$/.test(username)) {
    profileError.value = isVi.value
      ? 'Username phải gồm 3–32 ký tự chữ thường (a-z), số (0-9), dấu - hoặc _.'
      : 'Username must be 3–32 characters of lowercase letters, digits, - or _.'
    return
  }

  savingProfile.value = true
  try {
    const cleanAvatar = profileForm.avatarUrl.trim()
    const updated = await updateProfile({
      displayName,
      username,
      avatarUrl: cleanAvatar,
      clearAvatar: !cleanAvatar,
    })
    profileSuccess.value = isVi.value ? 'Đã cập nhật hồ sơ cá nhân.' : 'Profile updated successfully.'
    emit('updated', updated)
  } catch (err) {
    profileError.value = formatApiError(err, isVi.value, 'Không thể cập nhật hồ sơ.', 'Failed to update profile.')
  } finally {
    savingProfile.value = false
  }
}

async function handleSavePassword() {
  passwordError.value = ''
  passwordSuccess.value = ''

  if (!isGoogleOnlyNoPassword.value && !passwordForm.currentPassword) {
    passwordError.value = isVi.value ? 'Vui lòng nhập mật khẩu hiện tại.' : 'Please enter your current password.'
    return
  }
  if (passwordForm.newPassword.length < 8) {
    passwordError.value = isVi.value ? 'Mật khẩu mới phải có ít nhất 8 ký tự.' : 'New password must be at least 8 characters.'
    return
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    passwordError.value = isVi.value ? 'Mật khẩu xác nhận không khớp.' : 'Passwords do not match.'
    return
  }

  savingPassword.value = true
  try {
    await changePassword({
      currentPassword: isGoogleOnlyNoPassword.value ? undefined : passwordForm.currentPassword,
      newPassword: passwordForm.newPassword,
    })
    passwordForm.currentPassword = ''
    passwordForm.newPassword = ''
    passwordForm.confirmPassword = ''
    passwordSuccess.value = isVi.value ? 'Đã cập nhật mật khẩu.' : 'Password updated successfully.'
  } catch (err) {
    passwordError.value = formatApiError(err, isVi.value, 'Không thể đổi mật khẩu.', 'Failed to update password.')
  } finally {
    savingPassword.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && user"
      class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      :aria-label="isVi ? 'Cài đặt tài khoản' : 'Account settings'"
      @click.self="!savingProfile && !savingPassword && emit('close')"
    >
      <div class="flex max-h-[90vh] w-full max-w-xl flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <UserCog class="size-4" />
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-950">
                {{ isVi ? 'Cài đặt tài khoản' : 'Account settings' }}
              </h2>
              <p class="text-[11px] text-slate-500">{{ user.email }}</p>
            </div>
          </div>
          <button
            type="button"
            class="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            :disabled="savingProfile || savingPassword"
            @click="emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>

        <div class="flex-1 space-y-6 overflow-y-auto p-6">
          <!-- Section 1: Profile -->
          <form class="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5" @submit.prevent="handleSaveProfile">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-slate-900">
                {{ isVi ? 'Hồ sơ cá nhân' : 'Profile' }}
              </h3>
              <span
                v-if="user.googleLinked"
                class="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700"
              >
                <ShieldCheck class="size-3.5" />
                <span>{{ isVi ? 'Đã liên kết Google' : 'Google linked' }}</span>
              </span>
            </div>

            <div class="flex items-center gap-3">
              <div class="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white text-sm font-bold text-blue-700">
                <img
                  v-if="safeAvatarPreview"
                  :src="safeAvatarPreview"
                  :alt="profileForm.displayName || user.username"
                  class="h-full w-full object-cover"
                />
                <span v-else>{{ getInitials(profileForm.displayName, user.username) }}</span>
              </div>
              <div class="min-w-0 flex-1">
                <span class="block text-xs font-semibold text-slate-700">
                  {{ isVi ? 'Ảnh đại diện (URL hoặc tải lên)' : 'Avatar (URL or upload)' }}
                </span>
                <div class="mt-1 flex items-center gap-1.5">
                  <input
                    v-model="profileForm.avatarUrl"
                    type="text"
                    maxlength="500"
                    placeholder="https://… hoặc tải ảnh lên"
                    class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-normal text-slate-900 outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    class="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    :disabled="uploadingAvatar"
                    @click="avatarInputRef?.click()"
                  >
                    <Loader2 v-if="uploadingAvatar" class="size-3.5 animate-spin" />
                    <Upload v-else class="size-3.5" />
                    <span>{{ isVi ? 'Tải ảnh' : 'Upload' }}</span>
                  </button>
                  <button
                    type="button"
                    class="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    :disabled="uploadingAvatar"
                    :title="isVi ? 'Chọn từ kho ảnh' : 'Pick from media library'"
                    @click="avatarLibraryOpen = true"
                  >
                    <FolderOpen class="size-3.5" />
                  </button>
                  <button
                    v-if="profileForm.avatarUrl"
                    type="button"
                    class="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100"
                    :title="isVi ? 'Xóa ảnh' : 'Clear avatar'"
                    @click="profileForm.avatarUrl = ''"
                  >
                    <X class="size-3.5" />
                  </button>
                </div>
                <input ref="avatarInputRef" type="file" accept="image/*" class="sr-only" @change="handleAvatarUpload" />
              </div>
            </div>

            <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>{{ isVi ? 'Tên hiển thị' : 'Display name' }}</span>
              <input
                v-model="profileForm.displayName"
                type="text"
                required
                maxlength="120"
                class="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-blue-600"
              />
            </label>

            <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>Username (Handle)</span>
              <div class="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-blue-600">
                <span class="border-r border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">/@</span>
                <input
                  ref="usernameInputRef"
                  :value="profileForm.username"
                  type="text"
                  required
                  maxlength="32"
                  class="min-w-0 flex-1 px-3 py-2 font-mono text-sm font-normal text-slate-900 outline-none"
                  @input="onUsernameInput"
                />
              </div>
              <span class="text-[11px] font-normal text-slate-500">
                {{ isVi ? 'Link công khai:' : 'Public URL:' }}
                <code class="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-slate-700">{{ originPreview }}/@{{ cleanHandlePreview }}</code>
                · 3–32 (a-z, 0-9, -, _)
              </span>
            </label>

            <p v-if="profileError" role="alert" class="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {{ profileError }}
            </p>
            <p v-if="profileSuccess" class="flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">
              <CheckCircle2 class="size-3.5 shrink-0" />
              <span>{{ profileSuccess }}</span>
            </p>

            <div class="flex justify-end">
              <button
                type="submit"
                :disabled="savingProfile || uploadingAvatar"
                class="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Loader2 v-if="savingProfile" class="size-3.5 animate-spin" />
                <span>{{ savingProfile ? (isVi ? 'Đang lưu…' : 'Saving…') : (isVi ? 'Lưu hồ sơ' : 'Save profile') }}</span>
              </button>
            </div>
          </form>

          <!-- Section 2: Password -->
          <form class="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5" @submit.prevent="handleSavePassword">
            <div class="flex items-center gap-2">
              <KeyRound class="size-4 text-slate-600" />
              <h3 class="text-sm font-bold text-slate-900">
                {{
                  isGoogleOnlyNoPassword
                    ? (isVi ? 'Đặt mật khẩu đăng nhập' : 'Set a password')
                    : (isVi ? 'Đổi mật khẩu' : 'Change password')
                }}
              </h3>
            </div>

            <p v-if="isGoogleOnlyNoPassword" class="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
              {{
                isVi
                  ? 'Tài khoản của bạn hiện đăng nhập bằng Google. Đặt mật khẩu nếu bạn muốn đăng nhập thêm bằng username/email.'
                  : 'Your account currently uses Google Sign-In. Set a password if you also want to sign in with username/email.'
              }}
            </p>

            <label v-else class="grid gap-1.5 text-xs font-semibold text-slate-700">
              <span>{{ isVi ? 'Mật khẩu hiện tại' : 'Current password' }}</span>
              <div class="relative">
                <input
                  v-model="passwordForm.currentPassword"
                  :type="showCurrentPassword ? 'text' : 'password'"
                  required
                  autocomplete="current-password"
                  placeholder="••••••••"
                  class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3.5 pr-9 text-sm font-normal text-slate-900 outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  :aria-label="showCurrentPassword ? (isVi ? 'Ẩn mật khẩu' : 'Hide password') : (isVi ? 'Hiện mật khẩu' : 'Show password')"
                  @click="showCurrentPassword = !showCurrentPassword"
                >
                  <EyeOff v-if="showCurrentPassword" class="size-3.5" />
                  <Eye v-else class="size-3.5" />
                </button>
              </div>
            </label>

            <div class="grid gap-3 sm:grid-cols-2">
              <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
                <span>{{ isVi ? 'Mật khẩu mới (≥ 8 ký tự)' : 'New password (min 8 chars)' }}</span>
                <div class="relative">
                  <input
                    v-model="passwordForm.newPassword"
                    :type="showNewPassword ? 'text' : 'password'"
                    required
                    minlength="8"
                    autocomplete="new-password"
                    placeholder="••••••••"
                    class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3.5 pr-9 text-sm font-normal text-slate-900 outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    :aria-label="showNewPassword ? (isVi ? 'Ẩn mật khẩu' : 'Hide password') : (isVi ? 'Hiện mật khẩu' : 'Show password')"
                    @click="showNewPassword = !showNewPassword"
                  >
                    <EyeOff v-if="showNewPassword" class="size-3.5" />
                    <Eye v-else class="size-3.5" />
                  </button>
                </div>
              </label>

              <label class="grid gap-1.5 text-xs font-semibold text-slate-700">
                <span>{{ isVi ? 'Xác nhận mật khẩu mới' : 'Confirm new password' }}</span>
                <div class="relative">
                  <input
                    v-model="passwordForm.confirmPassword"
                    :type="showConfirmPassword ? 'text' : 'password'"
                    required
                    minlength="8"
                    autocomplete="new-password"
                    placeholder="••••••••"
                    class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3.5 pr-9 text-sm font-normal text-slate-900 outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    :aria-label="showConfirmPassword ? (isVi ? 'Ẩn mật khẩu' : 'Hide password') : (isVi ? 'Hiện mật khẩu' : 'Show password')"
                    @click="showConfirmPassword = !showConfirmPassword"
                  >
                    <EyeOff v-if="showConfirmPassword" class="size-3.5" />
                    <Eye v-else class="size-3.5" />
                  </button>
                </div>
              </label>
            </div>

            <p v-if="passwordError" role="alert" class="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {{ passwordError }}
            </p>
            <p v-if="passwordSuccess" class="flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">
              <CheckCircle2 class="size-3.5 shrink-0" />
              <span>{{ passwordSuccess }}</span>
            </p>

            <div class="flex justify-end">
              <button
                type="submit"
                :disabled="savingPassword"
                class="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <Loader2 v-if="savingPassword" class="size-3.5 animate-spin" />
                <span>
                  {{
                    savingPassword
                      ? (isVi ? 'Đang cập nhật…' : 'Updating…')
                      : isGoogleOnlyNoPassword
                        ? (isVi ? 'Đặt mật khẩu' : 'Set password')
                        : (isVi ? 'Cập nhật mật khẩu' : 'Update password')
                  }}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <MediaLibraryModal
      :open="avatarLibraryOpen"
      accept="image"
      @close="avatarLibraryOpen = false"
      @select="profileForm.avatarUrl = $event"
    />
  </Teleport>
</template>
