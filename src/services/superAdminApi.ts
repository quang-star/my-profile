import { apiRequest } from '@/services/api'
import type {
  AdminAiConfig,
  AdminOverview,
  AdminPage,
  AdminUpdatePagePayload,
  AdminUpdateUserPayload,
  AdminUser,
  FeatureFlags,
  HomeConfig,
  TestAiConfigResponse,
  UpdateAiConfigPayload,
} from '@/types/saas'

export const superAdminApi = {
  getOverview: () => apiRequest<AdminOverview>('/api/super-admin/overview'),

  listUsers: () => apiRequest<AdminUser[]>('/api/super-admin/users'),

  updateUser: (userId: string, payload: AdminUpdateUserPayload) =>
    apiRequest<AdminUser>(`/api/super-admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listPages: (params?: { visibility?: string; template?: boolean; username?: string }) => {
    const query = new URLSearchParams()
    if (params?.visibility) query.set('visibility', params.visibility)
    if (params?.template !== undefined) query.set('template', String(params.template))
    if (params?.username) query.set('username', params.username)
    const qs = query.toString()
    return apiRequest<AdminPage[]>(`/api/super-admin/pages${qs ? `?${qs}` : ''}`)
  },

  updatePage: (pageId: string, payload: AdminUpdatePagePayload) =>
    apiRequest<AdminPage>(`/api/super-admin/pages/${encodeURIComponent(pageId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deletePage: (pageId: string) =>
    apiRequest<void>(`/api/super-admin/pages/${encodeURIComponent(pageId)}`, {
      method: 'DELETE',
    }),

  getAiConfig: () => apiRequest<AdminAiConfig>('/api/super-admin/ai-config'),

  updateAiConfig: (payload: UpdateAiConfigPayload) =>
    apiRequest<AdminAiConfig>('/api/super-admin/ai-config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  testAiConfig: (payload?: { baseUrl?: string; apiKey?: string }) =>
    apiRequest<TestAiConfigResponse>('/api/super-admin/ai-config/test', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  getHomeConfig: () => apiRequest<HomeConfig>('/api/super-admin/home-config'),

  updateHomeConfig: (payload: HomeConfig) =>
    apiRequest<HomeConfig>('/api/super-admin/home-config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getFeatureFlags: () => apiRequest<FeatureFlags>('/api/super-admin/feature-flags'),

  updateFeatureFlags: (payload: FeatureFlags) =>
    apiRequest<FeatureFlags>('/api/super-admin/feature-flags', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
}
