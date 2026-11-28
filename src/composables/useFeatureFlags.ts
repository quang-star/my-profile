import { computed, ref } from 'vue'
import { useAuth } from '@/composables/useAuth'
import { pageApi } from '@/services/pageApi'
import {
  DEFAULT_FEATURE_FLAGS,
  normalizeFeatureFlags,
  type FeatureFlagKey,
  type FeatureFlags,
} from '@/types/saas'

const flags = ref<FeatureFlags>({ ...DEFAULT_FEATURE_FLAGS })
const loaded = ref(false)
let inflightLoad: Promise<FeatureFlags> | null = null

export function useFeatureFlags() {
  const { isSuperAdmin } = useAuth()

  async function loadFeatureFlags(force = false): Promise<FeatureFlags> {
    if (loaded.value && !force) return flags.value
    if (inflightLoad && !force) return inflightLoad

    inflightLoad = pageApi
      .getPublicFeatureFlags()
      .then((res) => {
        flags.value = normalizeFeatureFlags(res)
        loaded.value = true
        return flags.value
      })
      .catch(() => {
        loaded.value = true
        return flags.value
      })
      .finally(() => {
        inflightLoad = null
      })

    return inflightLoad
  }

  function setFeatureFlags(next: Partial<FeatureFlags>) {
    flags.value = normalizeFeatureFlags({ ...flags.value, ...next })
    loaded.value = true
  }

  function canUse(key: FeatureFlagKey): boolean {
    return isSuperAdmin.value || flags.value[key]
  }

  function isLocked(key: FeatureFlagKey): boolean {
    return !flags.value[key] && !isSuperAdmin.value
  }

  const isMaintenanceActiveForVisitor = computed(
    () => flags.value.maintenanceMode && !isSuperAdmin.value,
  )

  return {
    featureFlags: flags,
    featureFlagsLoaded: loaded,
    loadFeatureFlags,
    setFeatureFlags,
    canUse,
    isLocked,
    isMaintenanceActiveForVisitor,
  }
}
