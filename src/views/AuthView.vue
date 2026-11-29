<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Languages, Lock, Mail, Sparkles, UserPlus,
} from '@lucide/vue'
import { useAuth } from '@/composables/useAuth'
import { useFeatureFlags } from '@/composables/useFeatureFlags'
import { useI18n } from '@/composables/useI18n'
import { authApi } from '@/services/api'
import { formatApiError } from '@/utils/apiErrors'

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
  }) => void
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black'
      size?: 'large' | 'medium' | 'small'
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
      shape?: 'rectangular' | 'pill' | 'circle' | 'square'
      width?: number
      locale?: string
    },
  ) => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId
      }
    }
  }
}

type AuthMode = 'login' | 'register' | 'forgot' | 'reset'

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'
let gsiLoadPromise: Promise<void> | null = null

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Browser environment required'))
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve()
  }
  if (gsiLoadPromise) {
    return gsiLoadPromise
  }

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

const route = useRoute()
const router = useRouter()
const { isVi, locale, toggleLocale } = useI18n()
const { user, isAuthenticated, sessionNotice, clearSessionNotice, login, register, loginWithGoogle } = useAuth()
const { isLocked } = useFeatureFlags()
const registrationLocked = computed(() => isLocked('registrationEnabled'))
const googleLoginLocked = computed(() => isLocked('googleLoginEnabled'))

const mode = computed<AuthMode>(() => {
  if (route.path === '/register') return 'register'
  if (route.path === '/forgot-password') return 'forgot'
  if (route.path === '/reset-password') return 'reset'
  return 'login'
})
const isRegister = computed(() => mode.value === 'register')
const isForgot = computed(() => mode.value === 'forgot')
const isReset = computed(() => mode.value === 'reset')
const isAuthTabMode = computed(() => mode.value === 'login' || mode.value === 'register')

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
const resetCompleted = ref(false)
const showPassword = ref(false)
const showConfirmPassword = ref(false)
let googleCheckTimer: ReturnType<typeof setTimeout> | null = null
let isUnmounted = false

const form = reactive({
  username: '',
  email: '',
  displayName: '',
  password: '',
  confirmPassword: '',
  resetToken: '',
})

function applyUsernameQuery(raw: unknown) {
  if (typeof raw !== 'string') return
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32)
  if (cleaned) {
    form.username = cleaned
  }
}

function applyResetTokenQuery(raw: unknown) {
  if (typeof raw === 'string' && raw.trim()) {
    form.resetToken = raw.trim()
  }
}

applyUsernameQuery(route.query.username)
applyResetTokenQuery(route.query.token)

watch(
  () => route.query.username,
  (val) => applyUsernameQuery(val),
)

watch(
  () => route.query.token,
  (val) => applyResetTokenQuery(val),
)

watch(mode, () => {
  errorText.value = ''
  successText.value = ''
  smtpWarningText.value = ''
  googleSetupHint.value = false
  googleOriginWarning.value = false
  resetCompleted.value = false
  showPassword.value = false
  showConfirmPassword.value = false
  form.password = ''
  form.confirmPassword = ''
  if (isAuthTabMode.value && googleReady.value) {
    void renderGoogleButton()
  }
})

function defaultWorkspacePath(): string {
  return user.value?.username ? `/@${user.value.username}/edit` : '/'
}

function isSafeInternalRedirect(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')
}

function safeRedirectTarget(): string {
  const redirect = route.query.redirect
  return isSafeInternalRedirect(redirect) ? redirect : defaultWorkspacePath()
}

async function handleGoogleCredential(response: GoogleCredentialResponse) {
  if (!response.credential || googleLoading.value || loading.value) return
  errorText.value = ''
  googleLoading.value = true
  try {
    const cameFromClaim = isRegister.value || typeof route.query.username === 'string'
    const preferredUsername = cameFromClaim ? (form.username.trim() || undefined) : undefined
    const res = await loginWithGoogle(response.credential, preferredUsername)
    if (res.isNewUser) {
      await router.push(`/@${res.user.username}/edit?welcome=1`)
    } else {
      await router.push(safeRedirectTarget())
    }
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
  if (isUnmounted || !isAuthTabMode.value || !googleClientId.value || !googleReady.value) return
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
    const width = Math.min(392, Math.max(240, container.clientWidth || 360))
    gsi.renderButton(container, {
      theme: 'outline',
      size: 'large',
      text: isRegister.value ? 'signup_with' : 'continue_with',
      shape: 'pill',
      width,
      locale: isVi.value ? 'vi' : 'en',
    })
    googleCheckTimer = setTimeout(() => {
      if (isUnmounted || !googleBtnRef.value) return
      const iframe = googleBtnRef.value.querySelector('iframe')
      if (!iframe || iframe.offsetHeight === 0) {
        googleOriginWarning.value = true
      }
    }, 1200)
  } catch {
    googleOriginWarning.value = true
  }
}

watch([isRegister, isVi], () => {
  if (googleReady.value && isAuthTabMode.value) {
    void renderGoogleButton()
  }
})

onMounted(async () => {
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
})

onUnmounted(() => {
  isUnmounted = true
  if (googleCheckTimer) clearTimeout(googleCheckTimer)
})

function handleFallbackGoogleClick() {
  googleSetupHint.value = true
}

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
        ? 'Nếu email này đã đăng ký, chúng tôi đã gửi đường dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư (kể cả mục Spam).'
        : 'If an account exists for this email, we have sent a password reset link. Please check your inbox and spam folder.'
      if (!res.smtpConfigured) {
        smtpWarningText.value = isVi.value
          ? 'Lưu ý dev: Máy chủ chưa cấu hình SMTP_HOST nên email chưa được gửi ra ngoài — link đặt lại đã được in trong log backend.'
          : 'Dev notice: SMTP_HOST is not configured yet, so the reset link was printed to the backend server logs.'
      }
      return
    }

    if (isReset.value) {
      const token = form.resetToken.trim()
      if (!token) {
        errorText.value = isVi.value
          ? 'Thiếu mã xác thực đặt lại mật khẩu. Vui lòng mở link từ email.'
          : 'Missing reset token. Please open the link from your email.'
        return
      }
      if (form.password.length < 8) {
        errorText.value = isVi.value
          ? 'Mật khẩu mới phải có ít nhất 8 ký tự.'
          : 'New password must be at least 8 characters.'
        return
      }
      if (form.password !== form.confirmPassword) {
        errorText.value = isVi.value
          ? 'Mật khẩu xác nhận không khớp.'
          : 'Passwords do not match.'
        return
      }
      await authApi.resetPassword(token, form.password)
      resetCompleted.value = true
      form.password = ''
      form.confirmPassword = ''
      successText.value = isVi.value
        ? 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.'
        : 'Your password has been reset! You can now sign in with your new password.'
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
      const createdUser = await register({
        username,
        email: form.email.trim(),
        password: form.password,
        displayName: form.displayName.trim() || undefined,
      })
      const target = isSafeInternalRedirect(route.query.redirect)
        ? route.query.redirect
        : `/@${createdUser.username}/edit?welcome=1`
      await router.push(target)
    } else {
      if (!form.username.trim() || !form.password) {
        errorText.value = isVi.value
          ? 'Vui lòng nhập tài khoản/email và mật khẩu.'
          : 'Please enter username/email and password.'
        return
      }
      await login(form.username.trim(), form.password)
      await router.push(safeRedirectTarget())
    }
  } catch (err) {
    errorText.value = formatApiError(err, isVi.value, 'Thao tác thất bại. Vui lòng thử lại.', 'Action failed. Please try again.')
  } finally {
    loading.value = false
  }
}

const headingTitle = computed(() => {
  if (isForgot.value) return isVi.value ? 'Quên mật khẩu' : 'Forgot password'
  if (isReset.value) return isVi.value ? 'Đặt lại mật khẩu mới' : 'Set a new password'
  if (isRegister.value) return isVi.value ? 'Tạo tài khoản mới' : 'Create an account'
  return isVi.value ? 'Đăng nhập' : 'Sign in'
})

const headingSubtitle = computed(() => {
  if (isForgot.value) {
    return isVi.value
      ? 'Nhập email đã đăng ký để nhận đường dẫn đặt lại mật khẩu.'
      : 'Enter your registered email to receive a password reset link.'
  }
  if (isReset.value) {
    return isVi.value
      ? 'Nhập mật khẩu mới cho tài khoản của bạn.'
      : 'Choose a new password for your account.'
  }
  if (isRegister.value) {
    return isVi.value
      ? 'Tạo trang cá nhân & CV dạng khối miễn phí.'
      : 'Build your node-based portfolio & CV pages.'
  }
  return isVi.value
    ? 'Quản lý các bản trang và đường dẫn cá nhân của bạn.'
    : 'Manage your pages, templates, and personal link.'
})
</script>

<template>
  <div class="flex min-h-screen flex-col items-center justify-center bg-[#f6f4ef] px-4 py-10 text-zinc-900">
    <div class="mb-6 flex w-full max-w-md items-center justify-between">
      <RouterLink
        to="/"
        class="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950"
      >
        <ArrowLeft class="size-3.5" />
        <span>{{ isVi ? 'Về trang chủ' : 'Back to home' }}</span>
      </RouterLink>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-xs font-medium text-zinc-700 hover:bg-zinc-50"
        @click="toggleLocale"
      >
        <Languages class="size-3.5 text-zinc-500" />
        <span>{{ locale.toUpperCase() }}</span>
      </button>
    </div>

    <div class="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-7 shadow-sm">
      <div class="mb-6 flex items-center gap-3">
        <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-700 text-white">
          <Mail v-if="isForgot" class="size-5" />
          <KeyRound v-else-if="isReset" class="size-5" />
          <UserPlus v-else-if="isRegister" class="size-5" />
          <Lock v-else class="size-5" />
        </div>
        <div>
          <h1 class="text-lg font-bold text-zinc-950">{{ headingTitle }}</h1>
          <p class="text-xs text-zinc-500">{{ headingSubtitle }}</p>
        </div>
      </div>

      <!-- Session Notice Banner (Banned / Expired) -->
      <div
        v-if="sessionNotice"
        role="alert"
        class="mb-4 flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800"
      >
        <span>
          {{
            sessionNotice === 'banned'
              ? (isVi ? 'Tài khoản của bạn đã bị khóa bởi quản trị viên.' : 'Your account has been banned by an administrator.')
              : (isVi ? 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.' : 'Your session expired or is no longer valid. Please sign in again.')
          }}
        </span>
        <button type="button" class="shrink-0 font-bold text-rose-600 hover:text-rose-900" @click="clearSessionNotice">
          ×
        </button>
      </div>

      <!-- Login / Register Tabs -->
      <div v-if="isAuthTabMode" class="mb-5 grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-xs font-semibold">
        <RouterLink
          :to="{ path: '/login', query: route.query }"
          class="rounded-lg py-2 text-center transition-colors"
          :class="!isRegister ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'"
        >
          {{ isVi ? 'Đăng nhập' : 'Sign in' }}
        </RouterLink>
        <RouterLink
          :to="{ path: '/register', query: route.query }"
          class="inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-center transition-colors"
          :class="isRegister ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'"
        >
          <span>{{ isVi ? 'Đăng ký' : 'Register' }}</span>
          <span
            v-if="registrationLocked"
            class="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-800"
          >
            <Lock class="size-2.5" /> Soon
          </span>
        </RouterLink>
      </div>

      <!-- Google Sign-In Section (always visible on Login & Register) -->
      <div v-if="isAuthTabMode" class="mb-5 space-y-3">
        <button
          v-if="googleLoginLocked"
          type="button"
          disabled
          class="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-semibold text-zinc-400"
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
          class="flex w-full items-center justify-center gap-2.5 rounded-full border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 shadow-2xs transition-colors hover:bg-zinc-50"
          @click="handleFallbackGoogleClick"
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
                ? 'Đăng nhập Google không khả dụng trên tên miền/cổng hiện tại (origin chưa được cấp phép trên Google Console). Vui lòng dùng Email / Mật khẩu bên dưới.'
                : 'Google Sign-In is unavailable on this origin (not authorized in Google Console). Please use Email / Password below.')
              : (isVi
                ? 'Đăng nhập Google chưa được kích hoạt trên máy chủ. Hãy thêm biến môi trường APP_GOOGLE_CLIENT_ID (từ Google Cloud Console) rồi khởi động lại backend.'
                : 'Google Sign-In is not configured yet. Set APP_GOOGLE_CLIENT_ID in the backend environment and restart the server.')
          }}
        </p>

        <div class="flex items-center gap-3 pt-1">
          <div class="h-px flex-1 bg-zinc-200" />
          <span class="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            {{ isVi ? 'hoặc' : 'or' }}
          </span>
          <div class="h-px flex-1 bg-zinc-200" />
        </div>
      </div>

      <!-- FORGOT PASSWORD FORM -->
      <form v-if="isForgot" class="space-y-4" @submit.prevent="handleSubmit">
        <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
          <span>Email</span>
          <input
            v-model="form.email"
            type="email"
            required
            autocomplete="email"
            placeholder="you@example.com"
            class="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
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

        <div class="pt-1 text-center text-xs text-zinc-500">
          <RouterLink to="/login" class="font-semibold text-blue-700 hover:underline">
            {{ isVi ? '← Quay lại đăng nhập' : '← Back to sign in' }}
          </RouterLink>
        </div>
      </form>

      <!-- RESET PASSWORD FORM -->
      <form v-else-if="isReset" class="space-y-4" @submit.prevent="handleSubmit">
        <template v-if="!resetCompleted">
          <label v-if="!route.query.token" class="grid gap-1.5 text-xs font-semibold text-zinc-700">
            <span>{{ isVi ? 'Mã đặt lại mật khẩu (Token)' : 'Reset token' }}</span>
            <input
              v-model="form.resetToken"
              type="text"
              required
              :placeholder="isVi ? 'Dán mã từ email' : 'Paste token from email'"
              class="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 font-mono text-xs font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </label>

          <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
            <span>{{ isVi ? 'Mật khẩu mới (≥ 8 ký tự)' : 'New password (min 8 chars)' }}</span>
            <div class="relative">
              <input
                v-model="form.password"
                :type="showPassword ? 'text' : 'password'"
                required
                minlength="8"
                autocomplete="new-password"
                placeholder="••••••••"
                class="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 pl-3.5 pr-10 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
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
          </label>

          <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
            <span>{{ isVi ? 'Xác nhận mật khẩu mới' : 'Confirm new password' }}</span>
            <div class="relative">
              <input
                v-model="form.confirmPassword"
                :type="showConfirmPassword ? 'text' : 'password'"
                required
                minlength="8"
                autocomplete="new-password"
                placeholder="••••••••"
                class="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 pl-3.5 pr-10 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
              />
              <button
                type="button"
                class="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700"
                :aria-label="showConfirmPassword ? (isVi ? 'Ẩn mật khẩu' : 'Hide password') : (isVi ? 'Hiện mật khẩu' : 'Show password')"
                @click="showConfirmPassword = !showConfirmPassword"
              >
                <EyeOff v-if="showConfirmPassword" class="size-4" />
                <Eye v-else class="size-4" />
              </button>
            </div>
          </label>
        </template>

        <p v-if="errorText" role="alert" class="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {{ errorText }}
        </p>
        <p v-if="successText" class="flex items-start gap-2 rounded-xl bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-800">
          <CheckCircle2 class="mt-0.5 size-4 shrink-0 text-blue-600" />
          <span>{{ successText }}</span>
        </p>

        <RouterLink
          v-if="resetCompleted"
          :to="isAuthenticated && user?.username ? `/@${user.username}/edit` : '/login'"
          class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
        >
          <span>{{ isAuthenticated ? (isVi ? 'Về trang quản lý CV' : 'Go to My CVs') : (isVi ? 'Đăng nhập ngay' : 'Sign in now') }}</span>
        </RouterLink>

        <button
          v-else
          type="submit"
          :disabled="loading"
          class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
        >
          <span>{{ loading ? (isVi ? 'Đang cập nhật…' : 'Updating…') : (isVi ? 'Lưu mật khẩu mới' : 'Save new password') }}</span>
        </button>

        <div v-if="!resetCompleted" class="pt-1 text-center text-xs text-zinc-500">
          <RouterLink to="/login" class="font-semibold text-blue-700 hover:underline">
            {{ isVi ? '← Quay lại đăng nhập' : '← Back to sign in' }}
          </RouterLink>
        </div>
      </form>

      <!-- LOGIN / REGISTER FORM -->
      <form v-else class="space-y-4" @submit.prevent="handleSubmit">
        <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
          <span>{{ isRegister ? (isVi ? 'Handle / Username (public URL)' : 'Username (public handle)') : (isVi ? 'Tài khoản hoặc Email' : 'Username or Email') }}</span>
          <input
            v-model="form.username"
            type="text"
            required
            autocomplete="username"
            :placeholder="isRegister ? (isVi ? 'vd: minhtuan-dev' : 'e.g. minhtuan-dev') : 'username / email'"
            class="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
          />
          <span v-if="isRegister" class="text-[11px] font-normal text-zinc-500">
            {{ isVi ? 'Link trang của bạn sẽ là /@username (3–32 ký tự a-z, 0-9, -, _)' : 'Your public URL will be /@username (3–32 chars: a-z, 0-9, -, _)' }}
          </span>
        </label>

        <template v-if="isRegister">
          <label class="grid gap-1.5 text-xs font-semibold text-zinc-700">
            <span>{{ isVi ? 'Tên hiển thị' : 'Display name' }}</span>
            <input
              v-model="form.displayName"
              type="text"
              maxlength="120"
              :placeholder="isVi ? 'Nguyễn Minh Tuấn' : 'Your full name'"
              class="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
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
              class="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </label>
        </template>

        <div class="grid gap-1.5">
          <div class="flex items-center justify-between text-xs font-semibold text-zinc-700">
            <label for="auth-password">{{ isVi ? 'Mật khẩu' : 'Password' }}</label>
            <RouterLink
              v-if="!isRegister"
              to="/forgot-password"
              class="text-[11px] font-semibold text-blue-700 hover:underline"
            >
              {{ isVi ? 'Quên mật khẩu?' : 'Forgot password?' }}
            </RouterLink>
          </div>
          <div class="relative">
            <input
              id="auth-password"
              v-model="form.password"
              :type="showPassword ? 'text' : 'password'"
              required
              :minlength="isRegister ? 8 : undefined"
              :autocomplete="isRegister ? 'new-password' : 'current-password'"
              placeholder="••••••••"
              class="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 pl-3.5 pr-10 text-sm font-normal text-zinc-900 outline-none focus:border-blue-600 focus:bg-white"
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
</template>
