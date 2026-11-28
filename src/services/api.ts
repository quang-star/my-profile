import type {
  AuthResponse,
  ChangePasswordPayload,
  ForgotPasswordResponse,
  GoogleConfigResponse,
  MyFilesResponse,
  RegisterPayload,
  UpdateAccountPayload,
  UserProfile,
} from '@/types/saas'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
const TOKEN_KEY = 'my-profile-admin-jwt'

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string | null) {
  if (typeof window === 'undefined') return
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token)
  } else {
    window.localStorage.removeItem(TOKEN_KEY)
  }
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers = new Headers(options.headers)

  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}`
    try {
      const data = (await response.json()) as { error?: string; message?: string }
      errorMessage = data.error || data.message || errorMessage
    } catch {
      // Ignore non-JSON body
    }
    throw new ApiError(response.status, errorMessage)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export const authApi = {
  login: (username: string, password: string) =>
    apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  register: (payload: RegisterPayload) =>
    apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getGoogleConfig: () => apiRequest<GoogleConfigResponse>('/api/auth/google-config'),

  googleLogin: (credential: string, preferredUsername?: string) =>
    apiRequest<AuthResponse>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential, preferredUsername }),
    }),

  updateProfile: (payload: UpdateAccountPayload) =>
    apiRequest<AuthResponse>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  changePassword: (payload: ChangePasswordPayload) =>
    apiRequest<{ message: string }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (email: string) =>
    apiRequest<ForgotPasswordResponse>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, newPassword: string) =>
    apiRequest<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  me: () => apiRequest<UserProfile>('/api/auth/me'),
}

export const fileApi = {
  uploadFile: (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return apiRequest<{ id: string; url: string; filename: string; contentType: string; sizeBytes: number }>(
      '/api/upload',
      {
        method: 'POST',
        body: formData,
      },
    )
  },

  listMyFiles: () => apiRequest<MyFilesResponse>('/api/my/files'),

  deleteFile: (id: string) =>
    apiRequest<void>(`/api/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
}

export const portfolioApi = {
  uploadFile: fileApi.uploadFile,
}
