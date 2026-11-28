import { createRouter, createWebHistory } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, behavior: 'smooth' }
    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/views/HomeView.vue'),
    },
    {
      path: '/@:username/edit',
      name: 'my-workspace',
      component: () => import('@/views/DashboardView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/@:username/:slug/edit',
      name: 'page-editor',
      component: () => import('@/views/EditorView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/@:username',
      name: 'public-user',
      component: () => import('@/views/PublicPageView.vue'),
    },
    {
      path: '/@:username/:slug',
      name: 'public-page',
      component: () => import('@/views/PublicPageView.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/AuthView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('@/views/AuthView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('@/views/AuthView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('@/views/AuthView.vue'),
    },
    {
      path: '/dashboard',
      name: 'dashboard-redirect',
      component: () => import('@/views/DashboardView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/editor/:pageId',
      name: 'editor',
      component: () => import('@/views/EditorView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin',
      name: 'super-admin',
      component: () => import('@/views/SuperAdminView.vue'),
      meta: { requiresAuth: true, requiresSuperAdmin: true },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
    },
  ],
})

router.beforeEach(async (to) => {
  const { user, isAuthenticated, isSuperAdmin, restoreSession } = useAuth()
  await restoreSession()

  const workspacePath = user.value?.username ? `/@${user.value.username}/edit` : '/'

  if (to.meta.requiresAuth && !isAuthenticated.value) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'dashboard-redirect' && isAuthenticated.value && user.value?.username) {
    return { path: workspacePath, query: to.query }
  }
  if (
    to.name === 'my-workspace'
    && isAuthenticated.value
    && user.value?.username
    && String(to.params.username || '').toLowerCase() !== user.value.username.toLowerCase()
  ) {
    return { path: workspacePath, query: to.query }
  }
  if (to.meta.requiresSuperAdmin && !isSuperAdmin.value) {
    return { path: workspacePath }
  }
  if (to.meta.guestOnly && isAuthenticated.value) {
    return { path: workspacePath }
  }
})

export default router
