<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PublicPageShell from '@/components/pages/PublicPageShell.vue'
import { ApiError } from '@/services/api'
import { pageApi } from '@/services/pageApi'
import type { PublicPageResponse } from '@/types/saas'

const route = useRoute()
const data = ref<PublicPageResponse | null>(null)
const loading = ref(true)
const notFound = ref(false)
const errorText = ref('')

async function fetchPage() {
  const username = String(route.params.username || '').trim()
  const slug = typeof route.params.slug === 'string' ? route.params.slug.trim() : ''
  if (!username) {
    notFound.value = true
    loading.value = false
    return
  }

  loading.value = true
  notFound.value = false
  errorText.value = ''
  data.value = null
  try {
    data.value = slug
      ? await pageApi.getPublicUserSlug(username, slug)
      : await pageApi.getPublicUserPrimary(username)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      notFound.value = true
    } else {
      errorText.value = err instanceof Error ? err.message : 'Failed to load page'
    }
  } finally {
    loading.value = false
  }
}

watch(
  () => [route.params.username, route.params.slug],
  () => {
    void fetchPage()
  },
  { immediate: true },
)
</script>

<template>
  <PublicPageShell
    :data="data"
    :loading="loading"
    :not-found="notFound"
    :error-text="errorText"
  />
</template>
