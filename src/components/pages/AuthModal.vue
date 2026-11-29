<script setup lang="ts">
import { computed, nextTick, onUnmounted, reactive, ref, toRef, watch } from 'vue'
import { CheckCircle2, Eye, EyeOff, Lock, Mail, Sparkles, UserPlus, X } from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { useModalEffects } from '@/composables/useModalEffects'
import { authApi } from '@/services/api'
import { formatApiError } from '@/utils/apiErrors'

interface GoogleCredentialResponse {
  credential?: string
}

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'
let gsiLoadPromise: Promise<void> | null = null

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Browser environment required'))
  }
  if (window.google?.accounts?.id) return Promise.resolve()
  if (gsiLoadPromise) return gsiLoadPromise

  gsiLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT_SRC}"]`)
    if (existing) {
      if (window.google?.accounts?.id) {
        resolve()
        return
      }
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => {
        gsiLoadPromise = null
        reject(new Error('Failed to load Google Sign-In script'))
      }, { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = GSI_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gsiLoadPromise = null
      reject(new Error('Failed to load Google Sign-In script'))
    }
    document.head.appendChild(script)
  })
  return gsiLoadPromise
}

export type AuthModalMode = 'login' | 'register' | 'forgot'

const props = withDefaults(
  defineProps<{
    open: boolean
    initialMode?: AuthModalMode
    contextHint?: string
    initialUsername?: string
  }>(),
  {
    initialMode: 'login',
    contextHint: '',
    initialUsername: '',
  },
)

const emit = defineEmits<{
  close: []
  authenticated: [payload: { isNewUser: boolean }]
}>()

const { isVi } = useI18n()
const { login, register, loginWithGoogle } = useAuth()
const { isLocked } = useFeatureFlags()
const registrationLocked = computed(() => isLocked('registrationEnabled'))
const googleLoginLocked = computed(() => isLocked('googleLoginEnabled'))

const mode = ref<AuthModalMode>('login')
const loading = ref(false)
const googleLoading = ref(false)
const errorText = ref('')
const successText = ref('')
const smtpWarningText = ref('')
const googleSetupHint = ref(false)
const googleOriginWarning = ref(false)
const googleConfigChecked = ref(false)
const googleClientId = ref('')
const googleReady = ref(false)
const googleBtnRef = ref<HTMLElement | null>(null)
const showPassword = ref(false)
let googleCheckTimer: ReturnType<typeof setTimeout> | null = null
let isUnmounted = false

useModalEffects(toRef(props, 'open'), () => {
  if (!loading.value && !googleLoading.value) emit('close')
})

const form = reactive({
  username: '',
  email: '',
  displayName: '',
  password: '',
})

const isRegister = computed(() => mode.value === 'register')
const isForgot = computed(() => mode.value === 'forgot')
const isAuthTabMode = computed(() => mode.value === 'login' || mode.value === 'register')

async function initGoogleIfNeeded() {
  if (googleConfigChecked.value) {
    if (googleReady.value) await renderGoogleButton()
    return
  }

  let clientId = ''
  try {
    const cfg = await authApi.getGoogleConfig()
    if (cfg.enabled && cfg.clientId) {
      clientId = cfg.clientId.trim()
    }
  } catch {
    clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
  } finally {
    googleConfigChecked.value = true
  }

  if (isUnmounted || !clientId) return
  googleClientId.value = clientId

  try {
    await loadGoogleIdentityScript()
    if (isUnmounted) return
    googleReady.value = true
    await renderGoogleButton()
  } catch {
    googleClientId.value = ''
    googleReady.value = false
  }
}

async function handleGoogleCredential(response: GoogleCredentialResponse) {
  if (!response.credential || googleLoading.value || loading.value) return
  errorText.value = ''
  googleLoading.value = true
  try {
    const preferredUsername = isRegister.value ? (form.username.trim() || undefined) : undefined
    const res = await loginWithGoogle(response.credential, preferredUsername)
    emit('authenticated', { isNewUser: !!res.isNewUser })
  } catch (err) {
    errorText.value = formatApiError(
      err,
      isVi.value,
      'Đăng nhập Google thất bại. Vui lòng thử lại.',
      'Google Sign-In failed. Please try again.',
    )
  } finally {
    googleLoading.value = false
  }
}

async function renderGoogleButton() {
  if (isUnmounted || !props.open || !isAuthTabMode.value || !googleClientId.value || !googleReady.value) return
  await nextTick()
  const container = googleBtnRef.value
  const gsi = window.google?.accounts?.id
  if (!container || !gsi) return

  googleOriginWarning.value = false
  if (googleCheckTimer) clearTimeout(googleCheckTimer)

  try {
    container.innerHTML = ''
    gsi.initialize({
      client_id: googleClientId.value,
      callback: (response) => {
        void handleGoogleCredential(response)
      },
    })
    const width = Math.min(392, Math.max(240, container.clientWidth || 350))
    gsi.renderButton(container, {
      theme: 'outline',
      size: 'large',
      text: isRegister.value ? 'signup_with' : 'continue_with',
      shape: 'pill',
      width,
      locale: isVi.value ? 'vi' : 'en',
    })
    googleCheckTimer = setTimeout(() => {
      if (isUnmounted || !props.open || !googleBtnRef.value) return
      const iframe = googleBtnRef.value.querySelector('iframe')
      if (!iframe || iframe.offsetHeight === 0) {
        googleOriginWarning.value = true
      }
    }, 1200)
  } catch {
    googleOriginWarning.value = true
  }
}

function resetModalFields() {
  const prefillUsername =
    mode.value === 'register' && props.initialUsername
      ? props.initialUsername.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32)
      : ''
  form.username = prefillUsername
  form.email = ''
  form.displayName = ''
  form.password = ''
  showPassword.value = false
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    mode.value = props.initialMode
    errorText.value = ''
    successText.value = ''
    smtpWarningText.value = ''
    googleSetupHint.value = false
    googleOriginWarning.value = false
    resetModalFields()
    void initGoogleIfNeeded()
  },
)

watch(mode, () => {
  errorText.value = ''
  successText.value = ''
  smtpWarningText.value = ''
  googleSetupHint.value = false
  googleOriginWarning.value = false
  resetModalFields()
  if (props.open && isAuthTabMode.value && googleReady.value) {
    void renderGoogleButton()
  }
})

watch(isVi, () => {
  if (props.open && isAuthTabMode.value && googleReady.value) {
    void renderGoogleButton()
  }
})

onUnmounted(() => {
  isUnmounted = true
  if (googleCheckTimer) clearTimeout(googleCheckTimer)
})

async function handleSubmit() {
  errorText.value = ''
  successText.value = ''
  smtpWarningText.value = ''
  loading.value = true

  try {
    if (isForgot.value) {
      const email = form.email.trim()
      if (!email) {
        errorText.value = isVi.value ? 'Vui lòng nhập địa chỉ email.' : 'Please enter your email address.'
        return
      }
      const res = await authApi.forgotPassword(email)
      successText.value = isVi.value
        ? 'Nếu email này đã đăng ký, chúng tôi đã gửi đường dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư.'
        : 'If an account exists for this email, we have sent a password reset link.'
      if (!res.smtpConfigured) {
        smtpWarningText.value = isVi.value
          ? 'Lưu ý dev: Chưa cấu hình SMTP_HOST — link đặt lại đã được in trong log backend.'
          : 'Dev notice: SMTP_HOST is not configured — check backend logs for the reset link.'
      }
      return
    }

    if (isRegister.value) {
      if (registrationLocked.value) {
        errorText.value = isVi.value
          ? 'Tính năng đăng ký tài khoản mới hiện đang tạm khóa.'
          : 'New account registration is currently disabled.'
        return
      }
      const username = form.username.trim().toLowerCase()
      if (!/^[a-z0-9_-]{3,32}$/.test(username)) {
        errorText.value = isVi.value
          ? 'Username phải gồm 3–32 ký tự chữ thường (a-z), số (0-9), dấu - hoặc _.'
          : 'Username must be 3–32 characters of lowercase letters, digits, - or _.'
        return
      }
      if (form.password.length < 8) {
        errorText.value = isVi.value
          ? 'Mật khẩu phải có ít nhất 8 ký tự.'
          : 'Password must be at least 8 characters.'
        return
      }
      await register({
        username,
        email: form.email.trim(),
        password: form.password,
        displayName: form.displayName.trim() || undefined,
      })
      emit('authenticated', { isNewUser: true })
    } else {
      if (!form.username.trim() || !form.password) {
        errorText.value = isVi.value
          ? 'Vui lòng nhập tài khoản/email và mật khẩu.'
          : 'Please enter username/email and password.'
        return
      }
      await login(form.username.trim(), form.password)
      emit('authenticated', { isNewUser: false })
    }
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Thao tác thất bại. Vui lòng thử lại.', 'Action failed. Please try again.')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      :aria-label="isForgot ? (isVi ? 'Quên mật khẩu' : 'Forgot password') : isRegister ? (isVi ? 'Đăng ký' : 'Register') : (isVi ? 'Đăng nhập' : 'Sign in')"
      @click.self="!loading && !googleLoading && emit('close')"
    >
      <div class="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl sm:p-7">
        <button
          type="button"
          class="absolute right-4 top-4 rounded-xl p-1.5 text-zinc-400 transition-colors hover:bg-stone-100 hover:text-zinc-900"
          :disabled="loading || googleLoading"
          :aria-label="isVi ? 'Đóng' : 'Close'"
          @click="emit('close')"
        >
          <X class="size-4" />
        </button>

        <div class="mb-5 flex items-center gap-3 pr-8">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-700 text-white">
            <Mail v-if="isForgot" class="size-5" />
            <UserPlus v-else-if="isRegister" class="size-5" />
            <Lock v-else class="size-5" />
          </div>
          <div>
            <h2 class="text-base font-bold text-zinc-950">
              {{
                isForgot
                  ? (isVi ? 'Quên mật khẩu' : 'Forgot password')
                  : isRegister
                    ? (isVi ? 'Tạo tài khoản mới' : 'Create an account')
                    : (isVi ? 'Đăng nhập' : 'Sign in')
              }}
            </h2>
            <p class="text-xs text-zinc-500">
              {{
                isForgot
                  ? (isVi ? 'Nhập email để nhận link đặt lại mật khẩu.' : 'Enter your email for a reset link.')
                  : isRegister
                    ? (isVi ? 'Tạo trang cá nhân & CV miễn phí.' : 'Create your personal portfolio & CV.')
                    : (isVi ? 'Quản lý các mẫu trang và đường dẫn cá nhân.' : 'Manage your pages and personal link.')
              }}
            </p>
          </div>
        </div>

        <!-- Context Hint (e.g. template selection) -->
        <div
          v-if="contextHint && isAuthTabMode"
          class="mb-4 rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-blue-900"
        >
          <span class="font-semibold">{{ isVi ? 'Đăng nhập hoặc đăng ký để dùng mẫu:' : 'Sign in or register to use template:' }}</span>
          <span class="ml-1 font-bold">{{ contextHint }}</span>
        </div>

        <!-- Tabs -->
        <div v-if="isAuthTabMode" class="mb-5 grid grid-cols-2 rounded-xl bg-stone-100 p-1 text-xs font-semibold">
          <button
            type="button"
            class="rounded-lg py-2 text-center transition-colors"
            :class="!isRegister ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'"
            @click="mode = 'login'"
          >
            {{ isVi ? 'Đăng nhập' : 'Sign in' }}
          </button>
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-center transition-colors"
            :class="isRegister ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'"
            @click="mode = 'register'"
          >
            <span>{{ isVi ? 'Đăng ký' : 'Register' }}</span>
            <span
              v-if="registrationLocked"
              class="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-800"
            >
              <Lock class="size-2.5" /> Soon
            </span>
          </button>
        </div>

        <!-- Google Sign-In -->
        <div v-if="isAuthTabMode" class="mb-5 space-y-3">
          <button
            v-if="googleLoginLocked"
            type="button"
            disabled
            class="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs font-semibold text-zinc-400"
          >
            <Lock class="size-3.5" />
            <span>{{ isVi ? 'Đăng nhập Google đang tạm khóa' : 'Google Sign-In temporarily locked' }}</span>
            <span class="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800">Coming soon</span>
          </button>

          <div
            v-else-if="googleClientId && googleReady"
            class="relative flex min-h-11 items-center justify-center"
            :class="googleLoading ? 'pointer-events-none opacity-60' : ''"
          >
            <div ref="googleBtnRef" class="flex w-full justify-center" />
          </div>

          <button
            v-else-if="googleConfigChecked"
            type="button"
            class="flex w-full items-center justify-center gap-2.5 rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 shadow-2xs transition-colors hover:bg-stone-50"
            @click="googleSetupHint = true"
          >
            <svg class="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            <span>
              {{ isRegister ? (isVi ? 'Đăng ký bằng Google' : 'Sign up with Google') : (isVi ? 'Tiếp tục với Google' : 'Continue with Google') }}
            </span>
          </button>

          <p v-if="googleLoading" class="text-center text-xs font-medium text-blue-700">
            {{ isVi ? 'Đang xác thực với Google…' : 'Signing in with Google…' }}
          </p>

          <p
            v-if="googleSetupHint || googleOriginWarning"
            class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800"
          >
            {{
              googleOriginWarning
                ? (isVi
                  ? 'Đăng nhập Google không khả dụng trên tên miền/cổng hiện tại. Vui lòng dùng Email / Mật khẩu bên dưới.'
                  : 'Google Sign-In is unavailable on this origin. Please use Email / Password below.')
                : (isVi
                  ? 'Đăng nhập Google chưa được kích hoạt. Hãy cấu hình APP_GOOGLE_CLIENT_ID ở backend rồi khởi động lại.'
                  : 'Google Sign-In is not configured yet. Set APP_GOOGLE_CLIENT_ID on the backend and restart.')
            }}
          </p>

          <div class="flex items-center gap-3 pt-1">
            <div class="h-px flex-1 bg-stone-200" />
            <span class="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              {{ isVi ? 'hoặc' : 'or' }}
            </span>
            <div class="h-px flex-1 bg-stone-200" />
          </div>
        </div>

        <!-- Forgot Password Form -->
        <form v-if="isForgot" class="space-y-4" @submit.prevent="handleSubmit">
          <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
            <span>Email</span>
            <input
              v-model="form.email"
              type="email"
              required
              autocomplete="email"
              placeholder="you@example.com"
              class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </label>

          <p v-if="errorText" role="alert" class="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {{ errorText }}
          </p>
          <p v-if="successText" class="flex items-start gap-2 rounded-xl bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-800">
            <CheckCircle2 class="mt-0.5 size-4 shrink-0 text-blue-600" />
            <span>{{ successText }}</span>
          </p>
          <p v-if="smtpWarningText" class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {{ smtpWarningText }}
          </p>

          <button
            type="submit"
            :disabled="loading"
            class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
          >
            <span>{{ loading ? (isVi ? 'Đang gửi…' : 'Sending…') : (isVi ? 'Gửi link đặt lại mật khẩu' : 'Send reset link') }}</span>
          </button>

          <div class="pt-1 text-center text-xs">
            <button type="button" class="font-semibold text-blue-700 hover:underline" @click="mode = 'login'">
              {{ isVi ? '← Quay lại đăng nhập' : '← Back to sign in' }}
            </button>
          </div>
        </form>

        <!-- Login / Register Form -->
        <form v-else class="space-y-3.5" @submit.prevent="handleSubmit">
          <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
            <span>{{ isRegister ? (isVi ? 'Username (đường link /@username)' : 'Username (public handle)') : (isVi ? 'Tài khoản hoặc Email' : 'Username or Email') }}</span>
            <input
              v-model="form.username"
              type="text"
              required
              autocomplete="username"
              :placeholder="isRegister ? (isVi ? 'vd: minhtuan-dev' : 'e.g. minhtuan-dev') : 'username / email'"
              class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </label>

          <template v-if="isRegister">
            <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
              <span>{{ isVi ? 'Tên hiển thị' : 'Display name' }}</span>
              <input
                v-model="form.displayName"
                type="text"
                maxlength="120"
                :placeholder="isVi ? 'Nguyễn Minh Tuấn' : 'Your full name'"
                class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
              />
            </label>

            <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
              <span>Email</span>
              <input
                v-model="form.email"
                type="email"
                required
                autocomplete="email"
                placeholder="you@example.com"
                class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
              />
            </label>
          </template>

          <div class="grid gap-1.5">
            <div class="flex items-center justify-between text-xs font-semibold text-zinc-700">
              <label for="modal-auth-password">{{ isVi ? 'Mật khẩu' : 'Password' }}</label>
              <button
                v-if="!isRegister"
                type="button"
                class="text-[11px] font-semibold text-blue-700 hover:underline"
                @click="mode = 'forgot'"
              >
                {{ isVi ? 'Quên mật khẩu?' : 'Forgot password?' }}
              </button>
            </div>
            <div class="relative">
              <input
                id="modal-auth-password"
                v-model="form.password"
                :type="showPassword ? 'text' : 'password'"
                required
                :minlength="isRegister ? 8 : undefined"
                :autocomplete="isRegister ? 'new-password' : 'current-password'"
                placeholder="••••••••"
                class="w-full rounded-xl border border-stone-200 bg-stone-50 py-2.5 pl-3.5 pr-10 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
              />
              <button
                type="button"
                class="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700"
                :aria-label="showPassword ? (isVi ? 'Ẩn mật khẩu' : 'Hide password') : (isVi ? 'Hiện mật khẩu' : 'Show password')"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" class="size-4" />
                <Eye v-else class="size-4" />
              </button>
            </div>
            <span v-if="isRegister" class="text-[11px] font-normal text-zinc-500">
              {{ isVi ? 'Tối thiểu 8 ký tự.' : 'Minimum 8 characters.' }}
            </span>
          </div>

          <p v-if="errorText" role="alert" class="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {{ errorText }}
          </p>

          <div
            v-if="isRegister && registrationLocked"
            class="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
          >
            <Lock class="size-3.5 shrink-0" />
            <span>{{ isVi ? 'Tính năng đăng ký mới đang tạm khóa (Coming soon). Vui lòng đăng nhập nếu đã có tài khoản.' : 'New registration is temporarily disabled (Coming soon).' }}</span>
          </div>

          <button
            type="submit"
            :disabled="loading || googleLoading || (isRegister && registrationLocked)"
            class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Lock v-if="isRegister && registrationLocked" class="size-4" />
            <Sparkles v-else-if="isRegister" class="size-4" />
            <span>
              {{
                isRegister && registrationLocked
                  ? (isVi ? 'Đăng ký tạm khóa · Coming soon' : 'Registration locked · Coming soon')
                  : loading
                    ? (isVi ? 'Đang xử lý…' : 'Please wait…')
                    : isRegister
                      ? (isVi ? 'Tạo tài khoản' : 'Create account')
                      : (isVi ? 'Đăng nhập' : 'Sign in')
              }}
            </span>
          </button>
        </form>
      </div>
    </div>
  </Teleport>
</template>
