import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { BrowserGateError, type ApprovalGate, type BrowserActionKind } from './contracts.js'

const BLOCKED_SCHEMES = new Set(['file:', 'chrome:', 'edge:', 'javascript:', 'data:', 'about:'])
const MUTATING_ACTIONS = new Set<BrowserActionKind>(['submit', 'download', 'delete'])

export const VALID_BROWSER_ACTIONS = new Set<BrowserActionKind>([
  'click',
  'type',
  'select',
  'scroll',
  'submit',
  'download',
  'delete',
])

function normalizeHost(raw: string): string {
  let decoded = raw.trim()
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // keep raw
  }
  return decoded.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '')
}

function isLoopbackHost(host: string): boolean {
  const h = normalizeHost(host)
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0:0:0:0:0:0:0:1' || /^127\.\d+\.\d+\.\d+$/.test(h)
}

export function sanitizeUrl(rawUrl: string | URL): string {
  try {
    const u = rawUrl instanceof URL ? new URL(rawUrl.toString()) : new URL(rawUrl)
    u.username = ''
    u.password = ''
    return u.toString()
  } catch {
    return String(rawUrl).replace(/\/\/[^/@\s]+@/g, '//[REDACTED]@')
  }
}

export function assertSafeNavigationUrl(
  rawUrl: string,
  allowedDomains: readonly string[] = [],
  allowLoopback = false,
): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new BrowserGateError('E_BROWSER_INVALID_URL', `Invalid URL: ${rawUrl}`)
  }

  if (BLOCKED_SCHEMES.has(parsed.protocol) || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
    throw new BrowserGateError('E_BROWSER_BLOCKED_SCHEME', `Protocol "${parsed.protocol}" is forbidden`)
  }

  const host = normalizeHost(parsed.hostname)
  const explicitlyAllowedLoopback =
    isLoopbackHost(host) &&
    (allowLoopback || allowedDomains.some((d) => normalizeHost(d) === host))

  if (isBlockedSsrfHost(parsed.hostname) && !explicitlyAllowedLoopback) {
    throw new BrowserGateError('E_BROWSER_SSRF_BLOCKED', `SSRF guard blocked internal/metadata host: ${host}`)
  }

  if (allowedDomains.length > 0) {
    const ok = allowedDomains.some((d) => {
      const norm = normalizeHost(d)
      return host === norm || host.endsWith(`.${norm}`)
    })
    if (!ok) {
      throw new BrowserGateError('E_BROWSER_DOMAIN_NOT_ALLOWED', `Host "${host}" is not in allowedDomains`)
    }
  }

  return parsed
}

export async function assertSafeNavigationUrlWithDns(
  rawUrl: string,
  allowedDomains: readonly string[] = [],
  allowLoopback = false,
): Promise<URL> {
  const parsed = assertSafeNavigationUrl(rawUrl, allowedDomains, allowLoopback)
  const host = normalizeHost(parsed.hostname)
  if (isIP(host) !== 0) return parsed
  const explicitlyAllowedLoopback =
    isLoopbackHost(host) && (allowLoopback || allowedDomains.some((d) => normalizeHost(d) === host))
  if (explicitlyAllowedLoopback) return parsed
  let records
  try {
    records = await dnsLookup(host, { all: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return parsed
    throw err
  }
  for (const rec of records) {
    if (isBlockedSsrfHost(rec.address)) {
      throw new BrowserGateError(
        'E_BROWSER_SSRF_BLOCKED',
        `SSRF guard blocked DNS resolution of "${host}" to internal IP ${rec.address}`,
      )
    }
  }
  return parsed
}

export function isBlockedSsrfHost(host: string): boolean {
  const h = normalizeHost(host)
  if (
    !h ||
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h === '::' ||
    h === '::1' ||
    h === '0:0:0:0:0:0:0:0' ||
    h === '0:0:0:0:0:0:0:1' ||
    h === '0.0.0.0' ||
    h === 'metadata.google.internal' ||
    h === 'metadata.goog' ||
    /(?:^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|vcap\.me)$/i.test(h)
  ) {
    return true
  }
  const mappedV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(h)?.[1]
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(h)
  const nat64Hex = /^64:ff9b::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(h)
  let ipv4 = mappedV4 ?? (isIP(h) === 4 ? h : undefined)
  if (!ipv4 && mappedHex) {
    const hi = parseInt(mappedHex[1], 16)
    const lo = parseInt(mappedHex[2], 16)
    ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
  }
  if (!ipv4 && nat64Hex) {
    const hi = parseInt(nat64Hex[1], 16)
    const lo = parseInt(nat64Hex[2], 16)
    ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
  }

  if (ipv4) {
    const p = ipv4.split('.').map(Number)
    if (p[0] === 127 || p[0] === 10 || p[0] === 0) return true
    if (p[0] === 169 && p[1] === 254) return true
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true
    if (p[0] === 192 && p[1] === 168) return true
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true
  }
  if (
    isIP(h) === 6 &&
    (h.startsWith('fc') || h.startsWith('fd') || /^fe[89ab]/i.test(h) || h.startsWith('fec0') || h.startsWith('64:ff9b:'))
  ) {
    return true
  }
  return false
}

export function isMutatingBrowserAction(action: BrowserActionKind | string, targetLabel = ''): boolean {
  const normAction = String(action).trim().toLowerCase()
  if (MUTATING_ACTIONS.has(normAction as BrowserActionKind)) return true
  if (/\b(submit|pay|checkout|delete|remove|confirm|purchase|transfer)\b/i.test(targetLabel)) return true
  if (/(提交|支付|付款|下单|删除|移除|确认|购买|转账)/.test(targetLabel)) return true
  return false
}

export function isApprovalGranted(decision: unknown): { approved: boolean; reason?: string } {
  if (typeof decision === 'string') {
    const norm = decision.trim().toLowerCase()
    if (norm === 'allowed-once' || norm === 'allowed-always' || norm === 'allow' || norm === 'approved') {
      return { approved: true }
    }
    return { approved: false, reason: `Approval decision: ${decision}` }
  }
  if (decision && typeof decision === 'object') {
    const obj = decision as { approved?: boolean; reason?: string; decision?: string }
    if (typeof obj.approved === 'boolean') {
      return { approved: obj.approved, reason: obj.reason }
    }
    if (typeof obj.decision === 'string') {
      return isApprovalGranted(obj.decision)
    }
  }
  return { approved: false, reason: 'Unrecognized approval decision' }
}

export async function enforceActionApproval(params: {
  readOnly: boolean
  action: BrowserActionKind | string
  ref: string
  targetLabel?: string
  url: string
  approval?: ApprovalGate
  agent?: unknown
  callId?: string
  signal?: AbortSignal
}): Promise<void> {
  const mutating = isMutatingBrowserAction(params.action, params.targetLabel ?? '')
  if (!mutating) return

  if (params.readOnly) {
    throw new BrowserGateError(
      'E_BROWSER_READONLY_BLOCKED',
      `Action "${params.action}" on "${params.ref}" is blocked in read-only mode.`,
    )
  }
  if (!params.approval) {
    throw new BrowserGateError(
      'E_BROWSER_APPROVAL_REQUIRED',
      `Fail-closed: ctx.approval is required for mutating browser action "${params.action}".`,
    )
  }
  const safeUrl = sanitizeUrl(params.url)
  const summary = `Execute "${params.action}" on ${params.ref} at ${safeUrl}`
  const decision = await params.approval.request({
    agent: params.agent ?? { session: { id: 'dsh-browserbox' } },
    toolName: 'browser_act',
    callId: params.callId ?? `brw-${Date.now()}`,
    reason: summary,
    signal: params.signal,
    action: `browser_act:${params.action}`,
    summary,
    details: {
      action: params.action,
      ref: params.ref,
      targetLabel: params.targetLabel ?? '',
      url: safeUrl,
    },
  })
  const verdict = isApprovalGranted(decision)
  if (!verdict.approved) {
    throw new BrowserGateError(
      'E_BROWSER_APPROVAL_REJECTED',
      verdict.reason || 'Mutating browser action was rejected by approval gate.',
    )
  }
}

export function compressAriaSnapshot(rawText: string, maxBytes = 4096): string {
  const cap = Math.max(0, Math.min(Math.floor(maxBytes), 8192))
  if (cap === 0) return ''
  if (Buffer.byteLength(rawText, 'utf8') <= cap) return rawText
  const suffix = '\n...[ARIA tree truncated to budget]'
  const suffixBytes = Buffer.byteLength(suffix, 'utf8')
  if (cap <= suffixBytes) {
    let tiny = ''
    let used = 0
    for (const ch of rawText) {
      const chBytes = Buffer.byteLength(ch, 'utf8')
      if (used + chBytes > cap) break
      tiny += ch
      used += chBytes
    }
    return tiny
  }
  const limit = cap - suffixBytes
  let out = ''
  let used = 0
  for (const ch of rawText) {
    const chBytes = Buffer.byteLength(ch, 'utf8')
    if (used + chBytes > limit) break
    out += ch
    used += chBytes
  }
  return out + suffix
}
