import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  BrowserGateError,
  DEFAULT_BROWSER_GATE_CONFIG,
  type ApprovalGate,
  type BrowserActionKind,
  type BrowserGateConfig,
  type BrowserSession,
  type BrowserSnapshot,
  type RepV1EvidenceBundle,
} from './contracts.js'
import {
  assertSafeNavigationUrl,
  compressAriaSnapshot,
  enforceActionApproval,
} from './guards.js'

const WINDOWS_BROWSER_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]

const POSIX_BROWSER_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/microsoft-edge',
]

export function detectSystemBrowser(platform: NodeJS.Platform = process.platform): string {
  const envPath = process.env.DSH_BROWSER_PATH?.trim()
  if (envPath) return envPath
  const list = platform === 'win32' ? WINDOWS_BROWSER_CANDIDATES : POSIX_BROWSER_CANDIDATES
  for (const candidate of list) {
    if (existsSync(candidate)) return candidate
  }
  return platform === 'win32' ? 'msedge.exe' : 'chromium'
}

export class BrowserGateController {
  readonly #sessions = new Map<string, BrowserSession>()
  readonly #config: BrowserGateConfig
  readonly #evidenceDir: string

  constructor(config: Partial<BrowserGateConfig> = {}) {
    this.#config = { ...DEFAULT_BROWSER_GATE_CONFIG, ...config }
    const dshHome = process.env.DSH_HOME?.trim() || process.cwd()
    this.#evidenceDir = this.#config.evidenceDir ?? path.join(dshHome, 'dsh-browserbox', 'evidence')
  }

  async open(url: string): Promise<BrowserSession> {
    const safeUrl = assertSafeNavigationUrl(url, this.#config.allowedDomains)
    const sessionId = `bg-${randomUUID().slice(0, 8)}`
    const profileDir = path.join(os.tmpdir(), `dsh-browser-profile-${sessionId}`)
    await mkdir(profileDir, { recursive: true })

    const session: BrowserSession = {
      sessionId,
      url: safeUrl.toString(),
      profileDir,
      executablePath: detectSystemBrowser(),
      openedAt: new Date().toISOString(),
    }
    this.#sessions.set(sessionId, session)
    return { ...session }
  }

  async snapshot(sessionId: string, ariaSample?: string): Promise<BrowserSnapshot> {
    const session = this.#requireSession(sessionId)
    const rawTree = ariaSample ?? `document "${session.url}"\n  main [ref=e1]\n    heading "Page Ready" [ref=e2]`
    const compressed = compressAriaSnapshot(rawTree, this.#config.maxSnapshotBytes)
    return {
      sessionId,
      url: session.url,
      title: new URL(session.url).hostname,
      ariaTree: compressed,
      bytes: Buffer.byteLength(compressed, 'utf8'),
    }
  }

  async act(
    params: {
      sessionId: string
      action: BrowserActionKind
      ref: string
      value?: string
      targetLabel?: string
    },
    approval?: ApprovalGate,
  ): Promise<{ ok: true; sessionId: string; action: BrowserActionKind; ref: string }> {
    const session = this.#requireSession(params.sessionId)
    await enforceActionApproval({
      readOnly: this.#config.readOnly,
      action: params.action,
      ref: params.ref,
      targetLabel: params.targetLabel,
      url: session.url,
      approval,
    })
    return { ok: true, sessionId: params.sessionId, action: params.action, ref: params.ref }
  }

  async extractEvidence(
    sessionId: string,
    content: { textSummary?: string; tables?: string[][][] } = {},
  ): Promise<RepV1EvidenceBundle> {
    const session = this.#requireSession(sessionId)
    await mkdir(this.#evidenceDir, { recursive: true })
    const summary = compressAriaSnapshot(
      content.textSummary ?? `Captured page from ${session.url}`,
      4096,
    )
    const payload = {
      schema: 'rep/v1' as const,
      capturedAt: new Date().toISOString(),
      url: session.url,
      textSummary: summary,
      tables: content.tables ?? [],
    }
    const serialized = JSON.stringify(payload, null, 2)
    const sha256 = createHash('sha256').update(serialized, 'utf8').digest('hex')
    const evidencePath = path.join(this.#evidenceDir, `${sessionId}-${sha256.slice(0, 12)}.rep-v1.json`)
    await writeFile(evidencePath, serialized, { encoding: 'utf8', mode: 0o600 })
    return { ...payload, sha256, evidencePath }
  }

  async close(sessionId: string): Promise<{ closed: boolean; sessionId: string; profileCleaned: boolean }> {
    const session = this.#sessions.get(sessionId)
    if (!session) return { closed: false, sessionId, profileCleaned: false }
    this.#sessions.delete(sessionId)
    await rm(session.profileDir, { recursive: true, force: true }).catch(() => undefined)
    return { closed: true, sessionId, profileCleaned: true }
  }

  async closeAll(): Promise<number> {
    const ids = [...this.#sessions.keys()]
    for (const id of ids) {
      await this.close(id)
    }
    return ids.length
  }

  get activeSessionCount(): number {
    return this.#sessions.size
  }

  #requireSession(sessionId: string): BrowserSession {
    const session = this.#sessions.get(sessionId)
    if (!session) {
      throw new BrowserGateError('E_BROWSER_SESSION_NOT_FOUND', `Unknown browser session: ${sessionId}`)
    }
    return session
  }
}
