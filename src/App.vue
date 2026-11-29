<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterView } from 'vue-router'
import MaintenanceGate from '@/components/MaintenanceGate.vue'
import { useFeatureFlags } from '@/composables/useFeatureFlags'

const { loadFeatureFlags } = useFeatureFlags()

onMounted(() => {
  void loadFeatureFlags()
})
</script>

<template>
  <MaintenanceGate>
    <RouterView />
  </MaintenanceGate>
</template>
