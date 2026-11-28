import { computed, ref } from 'vue'
import { ApiError, authApi, getStoredToken, setStoredToken } from '@/services/api'
import type {
  AuthResponse,
  ChangePasswordPayload,
  RegisterPayload,
  UpdateAccountPayload,
  UserProfile,
} from '@/types/saas'

export type SessionNoticeType = '' | 'banned' | 'expired'

const user = ref<UserProfile | null>(null)
const sessionChecked = ref(false)
const sessionNotice = ref<SessionNoticeType>('')
let restorePromise: Promise<void> | null = null

function recordSessionAuthError(err: unknown) {
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
    sessionNotice.value = err.message.toLowerCase().includes('banned') ? 'banned' : 'expired'
  }
}

export function useAuth() {
  const isAuthenticated = computed(() => !!user.value)
  const isSuperAdmin = computed(() => user.value?.role === 'SUPER_ADMIN')

  function clearSessionNotice() {
    sessionNotice.value = ''
  }

  async function restoreSession(): Promise<void> {
    if (sessionChecked.value) return
    if (restorePromise) return restorePromise

    restorePromise = (async () => {
      const token = getStoredToken()
      if (!token) {
        user.value = null
        sessionChecked.value = true
        return
      }
      try {
        user.value = await authApi.me()
        sessionNotice.value = ''
      } catch (err) {
        recordSessionAuthError(err)
        setStoredToken(null)
        user.value = null
      } finally {
        sessionChecked.value = true
        restorePromise = null
      }
    })()

    return restorePromise
  }

  async function refreshMe(): Promise<void> {
    if (!getStoredToken()) {
      user.value = null
      return
    }
    try {
      user.value = await authApi.me()
    } catch (err) {
      recordSessionAuthError(err)
      setStoredToken(null)
      user.value = null
    }
  }

  async function login(username: string, password: string): Promise<UserProfile> {
    const res = await authApi.login(username, password)
    setStoredToken(res.token)
    user.value = res.user
    sessionNotice.value = ''
    sessionChecked.value = true
    return res.user
  }

  async function register(payload: RegisterPayload): Promise<UserProfile> {
    const res = await authApi.register(payload)
    setStoredToken(res.token)
    user.value = res.user
    sessionNotice.value = ''
    sessionChecked.value = true
    return res.user
  }

  async function loginWithGoogle(credential: string, preferredUsername?: string): Promise<AuthResponse> {
    const res = await authApi.googleLogin(credential, preferredUsername)
    setStoredToken(res.token)
    user.value = res.user
    sessionNotice.value = ''
    sessionChecked.value = true
    return res
  }

  async function updateProfile(payload: UpdateAccountPayload): Promise<UserProfile> {
    const res = await authApi.updateProfile(payload)
    setStoredToken(res.token)
    user.value = res.user
    sessionChecked.value = true
    return res.user
  }

  async function changePassword(payload: ChangePasswordPayload): Promise<void> {
    await authApi.changePassword(payload)
    await refreshMe()
  }

  function logout() {
    setStoredToken(null)
    user.value = null
    sessionNotice.value = ''
    sessionChecked.value = true
  }

  return {
    user,
    sessionChecked,
    sessionNotice,
    clearSessionNotice,
    isAuthenticated,
    isSuperAdmin,
    restoreSession,
    refreshMe,
    login,
    register,
    loginWithGoogle,
    updateProfile,
    changePassword,
    logout,
  }
}
