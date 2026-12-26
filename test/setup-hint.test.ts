import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'

test('browser_act readOnly pre-execute block includes setup-hint remediation', async () => {
  const registered: Array<{ name: string; execute: (args: Record<string, unknown>) => Promise<any> }> = []
  let hook: ((exec: { name: string; arguments?: unknown }, next: () => Promise<{ kind: 'allow' }>) => unknown) | undefined

  await apply({
    get: () => undefined,
    tools: { register: (t: any) => registered.push(t) },
    on: (ev: string, fn: (...args: any[]) => unknown) => {
      if (ev === 'tools/pre-execute') hook = fn as typeof hook
    },
  } as never)

  assert.ok(hook, 'tools/pre-execute hook should be registered')

  await assert.rejects(
    async () =>
      await hook?.(
        { name: 'browser_act', arguments: { action: 'click', ref: 'btn-1', targetLabel: 'Submit' } },
        async () => ({ kind: 'allow' as const }),
      ),
    (err: Error) => {
      assert.match(err.message, /E_BROWSER_PREEXEC_BLOCKED/)
      assert.match(err.message, /readOnly/)
      return true
    },
  )
})
