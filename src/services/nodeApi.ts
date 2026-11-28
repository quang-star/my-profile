import { apiRequest } from '@/services/api'
import type { BlockChanges, BlockState, ContentNode, NodeReorderItem, SaveNodePayload } from '@/types/node'

export const nodeApi = {
  getPageTree: (pageId: string) =>
    apiRequest<ContentNode[]>(`/api/pages/${encodeURIComponent(pageId)}/nodes`),

  createNode: (pageId: string, payload: SaveNodePayload) =>
    apiRequest<ContentNode>(`/api/pages/${encodeURIComponent(pageId)}/nodes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateNode: (pageId: string, id: string, payload: SaveNodePayload) =>
    apiRequest<ContentNode>(
      `/api/pages/${encodeURIComponent(pageId)}/nodes/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  deleteNode: (pageId: string, id: string) =>
    apiRequest<void>(
      `/api/pages/${encodeURIComponent(pageId)}/nodes/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      },
    ),

  reorderNodes: (pageId: string, items: NodeReorderItem[]) =>
    apiRequest<ContentNode[]>(`/api/pages/${encodeURIComponent(pageId)}/nodes/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),

  applyChanges: (pageId: string, changes: BlockChanges) =>
    apiRequest<ContentNode[]>(`/api/pages/${encodeURIComponent(pageId)}/nodes/changes`, {
      method: 'PUT',
      body: JSON.stringify(changes),
    }),

  resetDefaultTree: (pageId: string) =>
    apiRequest<ContentNode[]>(`/api/pages/${encodeURIComponent(pageId)}/nodes/reset`, {
      method: 'POST',
    }),

  importNodes: (pageId: string, blocks: BlockState[]) =>
    apiRequest<ContentNode[]>(`/api/pages/${encodeURIComponent(pageId)}/nodes/import`, {
      method: 'POST',
      body: JSON.stringify(blocks),
    }),
}
