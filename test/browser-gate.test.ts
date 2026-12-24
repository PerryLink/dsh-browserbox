import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { BrowserGateController } from '../lib/core.js'
import { assertSafeNavigationUrl } from '../lib/guards.js'
import { apply } from '../lib/index.js'

const mkUrl = (scheme: string, host: string, p = '') => `${scheme}://${host}${p}`

test('SSRF guard blocks cloud metadata 169.254.169.254, IPv4-mapped IPv6, localhost, and file scheme', () => {
  assert.throws(() => assertSafeNavigationUrl(mkUrl('http', '169.254.169.254', '/latest/meta-data/')), /E_BROWSER_SSRF_BLOCKED/)
  assert.throws(() => assertSafeNavigationUrl(mkUrl('http', '[::ffff:127.0.0.1]', '/admin')), /E_BROWSER_SSRF_BLOCKED/)
  assert.throws(() => assertSafeNavigationUrl(mkUrl('http', '127.0.0.1:9222', '/json')), /E_BROWSER_SSRF_BLOCKED/)
  assert.throws(() => assertSafeNavigationUrl(mkUrl('file', '', '/C:/Windows/win.ini')), /E_BROWSER_BLOCKED_SCHEME/)
  assert.equal(assertSafeNavigationUrl(mkUrl('https', 'docs.perrylink.local', '/report')).hostname, 'docs.perrylink.local')
})

test('browser_open, ARIA snapshot <=4KB, REP v1 evidence capture, and clean close', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-browser-evidence-'))
  t.after(() => rm(dir, { recursive: true, force: true }))

  const ctrl = new BrowserGateController({ evidenceDir: dir })
  const session = await ctrl.open(mkUrl('https', 'docs.perrylink.local', '/table'))
  const snap = await ctrl.snapshot(session.sessionId, 'row '.repeat(2500))
  assert.ok(snap.bytes <= 4096)

  const evidence = await ctrl.extractEvidence(session.sessionId, {
    textSummary: 'Q4 Financial Table',
    tables: [[['Metric', 'Value'], ['Revenue', '120M']]],
  })
  assert.equal(evidence.schema, 'rep/v1')
  assert.equal(evidence.sha256.length, 64)

  const closed = await ctrl.close(session.sessionId)
  assert.equal(closed.closed, true)
  assert.equal(ctrl.activeSessionCount, 0)
})

test('mutating submit action is blocked in readOnly mode and requires ctx.approval when writable', async () => {
  const roCtrl = new BrowserGateController({ readOnly: true })
  const s1 = await roCtrl.open(mkUrl('https', 'docs.perrylink.local', '/form'))
  await assert.rejects(
    () => roCtrl.act({ sessionId: s1.sessionId, action: 'submit', ref: 'btn-1' }),
    /E_BROWSER_READONLY_BLOCKED/,
  )
  await roCtrl.closeAll()

  const rwCtrl = new BrowserGateController({ readOnly: false })
  const s2 = await rwCtrl.open(mkUrl('https', 'docs.perrylink.local', '/form'))
  await assert.rejects(
    () => rwCtrl.act({ sessionId: s2.sessionId, action: 'submit', ref: 'btn-1' }),
    /E_BROWSER_APPROVAL_REQUIRED/,
  )
  const ok = await rwCtrl.act(
    { sessionId: s2.sessionId, action: 'submit', ref: 'btn-1' },
    { request: async () => ({ approved: true }) },
  )
  assert.equal(ok.ok, true)
  await rwCtrl.closeAll()
})

test('apply registers 5 tools and wires tools/pre-execute guard', async () => {
  const registered: Array<{ name: string }> = []
  let hook: ((exec: { name: string; arguments?: unknown }, next: () => Promise<{ kind: 'allow' }>) => unknown) | undefined
  await apply({
    get: () => undefined,
    tools: { register: (t: { name: string }) => registered.push(t) },
    on: (ev: string, fn: (...args: any[]) => unknown) => {
      if (ev === 'tools/pre-execute') hook = fn as typeof hook
    },
  } as never)
  assert.deepEqual(
    registered.map((t) => t.name),
    ['browser_open', 'browser_snapshot', 'browser_act', 'browser_extract', 'browser_close'],
  )
  await assert.rejects(
    async () => await hook?.({ name: 'browser_act', arguments: { action: 'submit', targetLabel: 'Pay Now' } }, async () => ({ kind: 'allow' as const })),
    /E_BROWSER_PREEXEC_BLOCKED/,
  )
})
