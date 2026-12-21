import { isIP } from 'node:net'
import { BrowserGateError, type ApprovalGate, type BrowserActionKind } from './contracts.js'

const BLOCKED_SCHEMES = new Set(['file:', 'chrome:', 'edge:', 'javascript:', 'data:', 'about:'])
const MUTATING_ACTIONS = new Set<BrowserActionKind>(['submit', 'download', 'delete'])

export function assertSafeNavigationUrl(rawUrl: string, allowedDomains: readonly string[] = []): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new BrowserGateError('E_BROWSER_INVALID_URL', `Invalid URL: ${rawUrl}`)
  }

  if (BLOCKED_SCHEMES.has(parsed.protocol) || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
    throw new BrowserGateError('E_BROWSER_BLOCKED_SCHEME', `Protocol "${parsed.protocol}" is forbidden`)
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (isBlockedSsrfHost(host)) {
    throw new BrowserGateError('E_BROWSER_SSRF_BLOCKED', `SSRF guard blocked internal/metadata host: ${host}`)
  }

  if (allowedDomains.length > 0) {
    const ok = allowedDomains.some((d) => {
      const norm = d.toLowerCase().trim()
      return host === norm || host.endsWith(`.${norm}`)
    })
    if (!ok) {
      throw new BrowserGateError('E_BROWSER_DOMAIN_NOT_ALLOWED', `Host "${host}" is not in allowedDomains`)
    }
  }

  return parsed
}

export function isBlockedSsrfHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!h || h === 'localhost' || h === '::1' || h === '0.0.0.0' || h === 'metadata.google.internal') {
    return true
  }
  const mappedV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(h)?.[1]
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(h)
  let ipv4 = mappedV4 ?? (isIP(h) === 4 ? h : undefined)
  if (!ipv4 && mappedHex) {
    const hi = parseInt(mappedHex[1], 16)
    const lo = parseInt(mappedHex[2], 16)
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
  if (isIP(h) === 6 && (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80'))) {
    return true
  }
  return false
}

export function isMutatingBrowserAction(action: BrowserActionKind, targetLabel = ''): boolean {
  if (MUTATING_ACTIONS.has(action)) return true
  return /\b(submit|pay|checkout|delete|remove|confirm|purchase|transfer|提交|支付|删除)\b/i.test(targetLabel)
}

export async function enforceActionApproval(params: {
  readOnly: boolean
  action: BrowserActionKind
  ref: string
  targetLabel?: string
  url: string
  approval?: ApprovalGate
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
  const decision = await params.approval.request({
    action: `browser_act:${params.action}`,
    summary: `Execute "${params.action}" on ${params.ref} at ${params.url}`,
    details: {
      action: params.action,
      ref: params.ref,
      targetLabel: params.targetLabel ?? '',
      url: params.url,
    },
  })
  if (!decision.approved) {
    throw new BrowserGateError(
      'E_BROWSER_APPROVAL_REJECTED',
      decision.reason || 'Mutating browser action was rejected by approval gate.',
    )
  }
}

export function compressAriaSnapshot(rawText: string, maxBytes = 4096): string {
  const cap = Math.min(maxBytes, 8192)
  if (Buffer.byteLength(rawText, 'utf8') <= cap) return rawText
  const suffix = '\n...[ARIA tree truncated to budget]'
  const limit = Math.max(128, cap - Buffer.byteLength(suffix, 'utf8'))
  return Buffer.from(rawText, 'utf8').subarray(0, limit).toString('utf8') + suffix
}
