/**
 * Cross-platform CUA (Computer-Use Agent) routing & headless browser fallback planner
 * for `dsh-browserbox`. Bridges Windows-native UIA (`dsh-click`) with headless CDP
 * automation on macOS, Linux, and headless CI/server environments while preserving
 * SSRF protection and Fail-Closed mutation approvals.
 */

export type CuaBackendKind = 'windows-uia' | 'headless-cdp' | 'unavailable'
export type CuaFallbackStep = 'dom-first' | 'ax-tree' | 'vision-fallback'

export interface CuaEnvironmentProbe {
  readonly platform: NodeJS.Platform
  readonly hasDesktopUia?: boolean
  readonly hasHeadlessBrowser?: boolean
  readonly targetKind?: 'desktop-native' | 'web-app'
}

export interface CuaStrategyDecision {
  readonly backend: CuaBackendKind
  readonly fallbackApplied: boolean
  readonly requiresApprovalForMutations: true
  readonly reason: string
  readonly recommendedPlugin: 'dsh-click' | 'dsh-browserbox' | null
  readonly fallbackChain: readonly CuaFallbackStep[]
  readonly riskLevel: 'low' | 'medium' | 'high'
}

/**
 * Selects the safest available CUA execution backend across Windows, macOS, and Linux.
 */
export function selectCuaStrategy(probe: CuaEnvironmentProbe): CuaStrategyDecision {
  const targetKind = probe.targetKind ?? 'web-app'
  if (targetKind === 'web-app' && probe.hasHeadlessBrowser !== false) {
    return {
      backend: 'headless-cdp',
      fallbackApplied: false,
      requiresApprovalForMutations: true,
      reason: 'Web target routed directly to isolated headless CDP browserbox with ARIA snapshots.',
      recommendedPlugin: 'dsh-browserbox',
      fallbackChain: ['dom-first', 'ax-tree', 'vision-fallback'],
      riskLevel: 'low',
    }
  }

  if (probe.platform === 'win32' && probe.hasDesktopUia === true) {
    return {
      backend: 'windows-uia',
      fallbackApplied: false,
      requiresApprovalForMutations: true,
      reason: 'Windows UIA desktop control available via dsh-click.',
      recommendedPlugin: 'dsh-click',
      fallbackChain: ['ax-tree', 'vision-fallback'],
      riskLevel: 'medium',
    }
  }

  if (probe.hasHeadlessBrowser !== false) {
    return {
      backend: 'headless-cdp',
      fallbackApplied: true,
      requiresApprovalForMutations: true,
      reason: `Desktop UIA unavailable on ${probe.platform}; degraded gracefully to cross-platform headless CDP fallback.`,
      recommendedPlugin: 'dsh-browserbox',
      fallbackChain: ['dom-first', 'ax-tree', 'vision-fallback'],
      riskLevel: 'medium',
    }
  }

  return {
    backend: 'unavailable',
    fallbackApplied: false,
    requiresApprovalForMutations: true,
    reason: 'Neither desktop UIA nor headless browser backend is available in this environment.',
    recommendedPlugin: null,
    fallbackChain: [],
    riskLevel: 'high',
  }
}
