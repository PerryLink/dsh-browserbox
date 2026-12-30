import test from 'node:test'
import assert from 'node:assert/strict'
import { selectCuaStrategy } from '../lib/index.js'

test('selectCuaStrategy routes win32 desktop to dsh-click and degrades non-win32 to headless CDP', () => {
  const winDesktop = selectCuaStrategy({
    platform: 'win32',
    hasDesktopUia: true,
    hasHeadlessBrowser: true,
    targetKind: 'desktop-native',
  })
  assert.equal(winDesktop.backend, 'windows-uia')
  assert.equal(winDesktop.recommendedPlugin, 'dsh-click')
  assert.equal(winDesktop.fallbackApplied, false)

  const linuxFallback = selectCuaStrategy({
    platform: 'linux',
    hasDesktopUia: false,
    hasHeadlessBrowser: true,
    targetKind: 'desktop-native',
  })
  assert.equal(linuxFallback.backend, 'headless-cdp')
  assert.equal(linuxFallback.recommendedPlugin, 'dsh-browserbox')
  assert.equal(linuxFallback.fallbackApplied, true)
  assert.equal(linuxFallback.requiresApprovalForMutations, true)

  const none = selectCuaStrategy({
    platform: 'darwin',
    hasDesktopUia: false,
    hasHeadlessBrowser: false,
    targetKind: 'desktop-native',
  })
  assert.equal(none.backend, 'unavailable')
})
