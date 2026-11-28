import { apiRequest } from '@/services/api'
import type { ContactMessage } from '@/types/profile'
import type {
  CreatePagePayload,
  FeatureFlags,
  HomeConfig,
  PageSummary,
  PublicPageResponse,
  TemplateSummary,
  UpdatePagePayload,
} from '@/types/saas'

export const pageApi = {
  getPublicFeatureFlags: () => apiRequest<FeatureFlags>('/api/public/feature-flags'),

  getPublicHomeConfig: () => apiRequest<HomeConfig>('/api/public/home-config'),

  getPublicHome: () => apiRequest<PublicPageResponse>('/api/public/home'),

  getPublicUserPrimary: (username: string) =>
    apiRequest<PublicPageResponse>(`/api/public/u/${encodeURIComponent(username)}`),

  getPublicUserSlug: (username: string, slug: string) =>
    apiRequest<PublicPageResponse>(
      `/api/public/u/${encodeURIComponent(username)}/${encodeURIComponent(slug)}`,
    ),

  getPublicTemplates: () => apiRequest<TemplateSummary[]>('/api/public/templates'),

  submitPageContact: (
    pageId: string,
    payload: { name: string; email: string; subject: string; message: string; website?: string },
  ) =>
    apiRequest<ContactMessage>(`/api/public/pages/${encodeURIComponent(pageId)}/contact`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyPages: () => apiRequest<PageSummary[]>('/api/my/pages'),

  getMyPage: (pageId: string) =>
    apiRequest<PageSummary>(`/api/my/pages/${encodeURIComponent(pageId)}`),

  createPage: (payload: CreatePagePayload) =>
    apiRequest<PageSummary>('/api/my/pages', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  duplicatePage: (pageId: string) =>
    apiRequest<PageSummary>(`/api/my/pages/${encodeURIComponent(pageId)}/duplicate`, {
      method: 'POST',
    }),

  updatePage: (pageId: string, payload: UpdatePagePayload) =>
    apiRequest<PageSummary>(`/api/my/pages/${encodeURIComponent(pageId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deletePage: (pageId: string) =>
    apiRequest<void>(`/api/my/pages/${encodeURIComponent(pageId)}`, {
      method: 'DELETE',
    }),

  getPageMessages: (pageId: string) =>
    apiRequest<ContactMessage[]>(`/api/my/pages/${encodeURIComponent(pageId)}/messages`),

  markMessageRead: (id: number, read: boolean) =>
    apiRequest<ContactMessage>(`/api/my/messages/${id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({ read }),
    }),

  deleteMessage: (id: number) =>
    apiRequest<void>(`/api/my/messages/${id}`, {
      method: 'DELETE',
    }),
}
