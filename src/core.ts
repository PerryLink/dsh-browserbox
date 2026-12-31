import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { get as httpGet } from 'node:http'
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
  VALID_BROWSER_ACTIONS,
  assertSafeNavigationUrlWithDns,
  compressAriaSnapshot,
  enforceActionApproval,
  sanitizeUrl,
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

interface CdpClient {
  send(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<Record<string, unknown>>
  close(): void
  readonly isOpen: boolean
}

interface RuntimeSession {
  session: BrowserSession
  child?: ChildProcess
  cdp?: CdpClient
  hasRealPage: boolean
  snapshotTaken: boolean
  knownRefs: Set<string>
}

const activeProfilesForExit = new Map<string, { profileDir: string; child?: ChildProcess; removeOnExit: boolean }>()
let exitHookRegistered = false

function ensureExitCleanupHook(): void {
  if (exitHookRegistered) return
  exitHookRegistered = true
  const sleepSyncMs = (ms: number) => {
    try {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
    } catch {
      const until = Date.now() + ms
      while (Date.now() < until) { /* spin fallback */ }
    }
  }
  const cleanupSync = () => {
    for (const entry of activeProfilesForExit.values()) {
      try {
        if (entry.child && !entry.child.killed) {
          if (process.platform === 'win32' && entry.child.pid) {
            try { spawnSync('taskkill.exe', ['/F', '/T', '/PID', String(entry.child.pid)], { windowsHide: true, stdio: 'ignore', timeout: 3000 }) } catch { /* ignore */ }
          }
          entry.child.kill('SIGKILL')
        }
      } catch {
        // ignore
      }
      if (entry.removeOnExit) {
        let removed = false
        for (let attempt = 0; attempt < 10; attempt += 1) {
          try {
            rmSync(entry.profileDir, { recursive: true, force: true })
          } catch {
            // wait for Windows browser process handles to release
          }
          if (!existsSync(entry.profileDir)) {
            removed = true
            break
          }
          sleepSyncMs(120)
        }
        if (!removed && process.platform === 'win32') {
          try {
            const killer = spawn(
              process.execPath,
              [
                '-e',
                'const fs=require("node:fs");setTimeout(()=>{try{fs.rmSync(process.argv[1],{recursive:true,force:true})}catch{}},1500)',
                entry.profileDir,
              ],
              {
                detached: true,
                windowsHide: true,
                stdio: 'ignore',
              },
            )
            killer.unref()
          } catch {
            // ignore
          }
        }
      }
    }
    activeProfilesForExit.clear()
  }
  process.once('exit', cleanupSync)
}

function fetchDevToolsTargets(port: number): Promise<Array<{ type?: string; webSocketDebuggerUrl?: string }>> {
  return new Promise((resolve, reject) => {
    const req = httpGet({ hostname: '127.0.0.1', port, path: '/json/list', timeout: 3000 }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          resolve(Array.isArray(parsed) ? parsed : [])
        } catch (err) {
          reject(err)
        }
      })
    })
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy(new Error('DevTools /json/list timeout'))
    })
  })
}

async function connectCdpWebSocket(wsUrl: string, timeoutMs = 4000): Promise<CdpClient> {
  const WsCtor = (globalThis as unknown as { WebSocket?: typeof WebSocket }).WebSocket
  if (!WsCtor) {
    throw new BrowserGateError('E_BROWSER_CDP_UNAVAILABLE', 'Global WebSocket is not available in this Node runtime')
  }
  const ws = new WsCtor(wsUrl)
  let nextId = 1
  const pending = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>()

  const rejectAll = (err: Error) => {
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer)
      entry.reject(err)
      pending.delete(id)
    }
  }

  const client: CdpClient = {
    get isOpen() {
      return ws.readyState === 1
    },
    send(method: string, params: Record<string, unknown> = {}, callTimeoutMs = 4000) {
      if (ws.readyState !== 1) {
        return Promise.reject(new BrowserGateError('E_BROWSER_SESSION_CRASHED', 'Browser CDP connection is closed'))
      }
      const id = nextId++
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new BrowserGateError('E_BROWSER_CDP_TIMEOUT', `CDP call ${method} timed out after ${callTimeoutMs}ms`))
        }, callTimeoutMs)
        timer.unref?.()
        pending.set(id, { resolve, reject, timer })
        ws.send(JSON.stringify({ id, method, params }))
      })
    },
    close() {
      rejectAll(new BrowserGateError('E_BROWSER_SESSION_CLOSED', 'Browser session closed'))
      try {
        ws.close()
      } catch {
        // ignore
      }
    },
  }

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP WebSocket open timeout')), timeoutMs)
    timer.unref?.()
    ws.addEventListener('open', () => {
      clearTimeout(timer)
      resolve()
    })
    ws.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('CDP WebSocket error'))
    })
  })

  ws.addEventListener('close', () => {
    rejectAll(new BrowserGateError('E_BROWSER_SESSION_CRASHED', 'Browser CDP connection closed unexpectedly'))
  })

  ws.addEventListener('message', (ev) => {
    try {
      const msg = JSON.parse(String(ev.data)) as { id?: number; result?: Record<string, unknown>; error?: { message?: string }; method?: string }
      if (msg.method === 'Page.javascriptDialogOpening') {
        void client.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => undefined)
        return
      }
      if (typeof msg.id === 'number') {
        const entry = pending.get(msg.id)
        if (!entry) return
        pending.delete(msg.id)
        clearTimeout(entry.timer)
        if (msg.error) {
          entry.reject(new BrowserGateError('E_BROWSER_CDP_ERROR', msg.error.message || 'CDP error'))
        } else {
          entry.resolve(msg.result ?? {})
        }
      }
    } catch {
      // ignore malformed message
    }
  })

  return client
}

async function launchHeadlessBrowser(
  executablePath: string,
  profileDir: string,
): Promise<{ child: ChildProcess; cdp: CdpClient }> {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ]
  const child = spawn(executablePath, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  })

  const debugPort = await new Promise<number>((resolve, reject) => {
    let stderrBuf = ''
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // ignore
      }
      reject(new Error('Timed out waiting for DevTools listening port'))
    }, 4500)
    timer.unref?.()

    child.once('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`Browser exited prematurely with code ${code}`))
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8')
      const m = /DevTools listening on \S+:(\d+)\//i.exec(stderrBuf)
      if (m) {
        clearTimeout(timer)
        resolve(Number(m[1]))
      }
    })
  })

  const targets = await fetchDevToolsTargets(debugPort)
  const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) ?? targets[0]
  if (!pageTarget?.webSocketDebuggerUrl) {
    child.kill('SIGKILL')
    throw new Error('No DevTools page target found')
  }

  const cdp = await connectCdpWebSocket(pageTarget.webSocketDebuggerUrl)
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  return { child, cdp }
}

export class BrowserGateController {
  readonly #sessions = new Map<string, RuntimeSession>()
  readonly #config: BrowserGateConfig
  readonly #evidenceDir: string

  constructor(config: Partial<BrowserGateConfig> = {}) {
    this.#config = { ...DEFAULT_BROWSER_GATE_CONFIG, ...config }
    const dshHome = process.env.DSH_HOME?.trim() || process.cwd()
    this.#evidenceDir = this.#config.evidenceDir ?? path.join(dshHome, 'dsh-browserbox', 'evidence')
  }

  async open(url: string): Promise<BrowserSession> {
    const safeUrl = await assertSafeNavigationUrlWithDns(
      url,
      this.#config.allowedDomains,
      this.#config.allowLoopback === true,
    )
    const sessionId = `bg-${randomUUID().slice(0, 8)}`
    let profileDir: string
    let removeOnExit = true
    if (typeof this.#config.isolatedProfile === 'string' && this.#config.isolatedProfile.trim()) {
      profileDir = path.join(this.#config.isolatedProfile.trim(), `dsh-browser-profile-${sessionId}`)
    } else if (this.#config.isolatedProfile === false) {
      const dshHome = process.env.DSH_HOME?.trim() || os.tmpdir()
      profileDir = path.join(dshHome, 'dsh-browserbox', 'persistent-profile')
      removeOnExit = false
    } else {
      profileDir = path.join(os.tmpdir(), `dsh-browser-profile-${sessionId}`)
    }
    await mkdir(profileDir, { recursive: true })
    ensureExitCleanupHook()

    const executablePath = detectSystemBrowser()
    let child: ChildProcess | undefined
    let cdp: CdpClient | undefined
    let hasRealPage = false
    let launchError: string | undefined

    if (existsSync(executablePath)) {
      try {
        const launched = await launchHeadlessBrowser(executablePath, profileDir)
        child = launched.child
        cdp = launched.cdp
        const navRes = await cdp.send('Page.navigate', { url: safeUrl.toString() }, 4000)
        if (!navRes.errorText) {
          await new Promise((r) => setTimeout(r, 250))
          hasRealPage = true
        } else {
          launchError = String(navRes.errorText)
        }
      } catch (err) {
        launchError = err instanceof Error ? err.message : String(err)
        if (cdp) cdp.close()
        if (child && !child.killed) {
          try {
            child.kill('SIGKILL')
          } catch {
            // ignore
          }
        }
        cdp = undefined
        child = undefined
        hasRealPage = false
      }
    } else {
      launchError = `Browser executable not found: ${executablePath}`
    }

    if (!hasRealPage && this.#config.strictBrowser) {
      throw new BrowserGateError('E_BROWSER_LAUNCH_FAILED', launchError || 'Headless browser unavailable')
    }

    const session: BrowserSession = {
      sessionId,
      url: sanitizeUrl(safeUrl),
      profileDir,
      executablePath,
      openedAt: new Date().toISOString(),
      ...(!hasRealPage ? { isFallback: true, ...(launchError ? { launchError } : {}) } : {}),
    }
    if (child?.pid !== undefined) {
      session.pid = child.pid
    }

    const runtime: RuntimeSession = {
      session,
      child,
      cdp,
      hasRealPage,
      snapshotTaken: false,
      knownRefs: new Set<string>(),
    }
    this.#sessions.set(sessionId, runtime)
    activeProfilesForExit.set(sessionId, { profileDir, child, removeOnExit })
    return { ...session }
  }

  async snapshot(sessionId: string, ariaSample?: string): Promise<BrowserSnapshot> {
    const rt = this.#requireSession(sessionId)
    rt.snapshotTaken = true

    if (ariaSample !== undefined) {
      const compressed = compressAriaSnapshot(ariaSample, this.#config.maxSnapshotBytes)
      return {
        sessionId,
        url: rt.session.url,
        title: new URL(rt.session.url).hostname,
        ariaTree: compressed,
        bytes: Buffer.byteLength(compressed, 'utf8'),
      }
    }

    if (rt.cdp?.isOpen && rt.hasRealPage) {
      try {
        const evalRes = await rt.cdp.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const title = document.title || location.hostname;
            const url = location.href;
            const lines = ['document ' + JSON.stringify(title) + ' (' + url + ')'];
            const refs = [];
            let idx = 1;
            const els = document.querySelectorAll('h1,h2,h3,main,form,button,a,input,select,textarea,table,[role]');
            for (const el of els) {
              const ref = 'e' + (idx++);
              el.setAttribute('data-dsh-ref', ref);
              refs.push(ref);
              const tag = el.tagName.toLowerCase();
              const role = el.getAttribute('role') || tag;
              const label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('name') || el.getAttribute('placeholder') || el.getAttribute('value') || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
              lines.push('  ' + role + ' ' + JSON.stringify(label) + ' [ref=' + ref + ']');
              if (idx > 80) break;
            }
            const bodyText = (document.body && document.body.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 600);
            if (bodyText) lines.push('  text ' + JSON.stringify(bodyText));
            return { title, url, tree: lines.join('\\n'), refs };
          })()`,
        })
        const val = (evalRes.result as { value?: { title?: string; url?: string; tree?: string; refs?: string[] } } | undefined)?.value
        if (val?.tree) {
          rt.knownRefs = new Set(val.refs ?? [])
          const liveUrl = sanitizeUrl(val.url || rt.session.url)
          rt.session.url = liveUrl
          const compressed = compressAriaSnapshot(val.tree, this.#config.maxSnapshotBytes)
          return {
            sessionId,
            url: liveUrl,
            title: val.title || new URL(liveUrl).hostname,
            ariaTree: compressed,
            bytes: Buffer.byteLength(compressed, 'utf8'),
          }
        }
      } catch (err) {
        if (err instanceof BrowserGateError) throw err
      }
    }

    if (this.#config.strictBrowser) {
      throw new BrowserGateError('E_BROWSER_UNAVAILABLE', 'No live browser page is attached to this session')
    }
    rt.knownRefs = new Set(['e1', 'e2'])
    const rawTree = `document "${rt.session.url}" [fallback]\n  main [ref=e1]\n    heading "Page Ready" [ref=e2]`
    const compressed = compressAriaSnapshot(rawTree, this.#config.maxSnapshotBytes)
    return {
      sessionId,
      url: rt.session.url,
      title: new URL(rt.session.url).hostname,
      ariaTree: compressed,
      bytes: Buffer.byteLength(compressed, 'utf8'),
      isFallback: true,
    }
  }

  async act(
    params: {
      sessionId: string
      action: BrowserActionKind | string
      ref: string
      value?: string
      targetLabel?: string
      agent?: unknown
      callId?: string
      signal?: AbortSignal
    },
    approval?: ApprovalGate,
  ): Promise<{ ok: true; sessionId: string; action: BrowserActionKind; ref: string; isFallback?: boolean }> {
    const rt = this.#requireSession(params.sessionId)
    const normAction = String(params.action).trim().toLowerCase()
    if (!VALID_BROWSER_ACTIONS.has(normAction as BrowserActionKind)) {
      throw new BrowserGateError(
        'E_BROWSER_INVALID_ACTION',
        `Unsupported browser action "${params.action}". Allowed: ${[...VALID_BROWSER_ACTIONS].join(', ')}`,
      )
    }
    const action = normAction as BrowserActionKind

    await enforceActionApproval({
      readOnly: this.#config.readOnly,
      action,
      ref: params.ref,
      targetLabel: params.targetLabel,
      url: rt.session.url,
      approval,
      agent: params.agent,
      callId: params.callId,
      signal: params.signal,
    })

    if ((rt.snapshotTaken || rt.hasRealPage) && !rt.knownRefs.has(params.ref)) {
      throw new BrowserGateError(
        'E_BROWSER_REF_NOT_FOUND',
        `Unknown element ref "${params.ref}". Take a browser_snapshot first and use a valid ref.`,
      )
    }

    if (rt.cdp && rt.hasRealPage) {
      if (!rt.cdp.isOpen) {
        throw new BrowserGateError('E_BROWSER_SESSION_CRASHED', 'Browser process terminated unexpectedly')
      }
      const evalRes = await rt.cdp.send('Runtime.evaluate', {
        returnByValue: true,
        awaitPromise: true,
        expression: `(() => {
          const el = document.querySelector('[data-dsh-ref=' + JSON.stringify(${JSON.stringify(params.ref)}) + ']');
          if (!el) return { found: false };
          const act = ${JSON.stringify(action)};
          const val = ${JSON.stringify(params.value ?? '')};
          if (act === 'click' || act === 'download' || act === 'delete') {
            el.click();
          } else if (act === 'type') {
            if ('value' in el) {
              el.value = val;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
          } else if (act === 'select') {
            if ('value' in el) {
              el.value = val;
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
          } else if (act === 'submit') {
            if (el.tagName === 'FORM') el.requestSubmit ? el.requestSubmit() : el.submit();
            else if (el.form) el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit();
            else el.click();
          } else if (act === 'scroll') {
            el.scrollIntoView({ behavior: 'instant', block: 'center' });
          }
          return { found: true };
        })()`,
      })
      const val = (evalRes.result as { value?: { found?: boolean } } | undefined)?.value
      if (!val?.found) {
        throw new BrowserGateError('E_BROWSER_REF_NOT_FOUND', `Element ref "${params.ref}" is no longer present in DOM`)
      }
      await new Promise((r) => setTimeout(r, 150))
      return { ok: true, sessionId: params.sessionId, action, ref: params.ref }
    }

    if (this.#config.strictBrowser) {
      throw new BrowserGateError('E_BROWSER_UNAVAILABLE', 'Cannot perform browser action without a live browser page')
    }
    return { ok: true, sessionId: params.sessionId, action, ref: params.ref, isFallback: true }
  }

  async extractEvidence(
    sessionId: string,
    content: { textSummary?: string; tables?: string[][][] } = {},
  ): Promise<RepV1EvidenceBundle> {
    const rt = this.#requireSession(sessionId)
    await mkdir(this.#evidenceDir, { recursive: true })

    let textSummary = content.textSummary
    let tables = content.tables

    if ((textSummary === undefined || tables === undefined) && rt.cdp?.isOpen && rt.hasRealPage) {
      try {
        const evalRes = await rt.cdp.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const textSummary = (document.body && document.body.innerText || '').trim();
            const tables = Array.from(document.querySelectorAll('table')).map((tbl) =>
              Array.from(tbl.querySelectorAll('tr')).map((tr) =>
                Array.from(tr.querySelectorAll('th,td')).map((cell) => (cell.innerText || '').trim())
              )
            );
            return { textSummary, tables };
          })()`,
        })
        const val = (evalRes.result as { value?: { textSummary?: string; tables?: string[][][] } } | undefined)?.value
        if (textSummary === undefined && val?.textSummary) textSummary = val.textSummary
        if (tables === undefined && Array.isArray(val?.tables)) tables = val.tables
      } catch {
        // fallback to default summary
      }
    }

    const summary = compressAriaSnapshot(
      textSummary ?? `Captured page from ${rt.session.url}`,
      4096,
    )
    const payload = {
      schema: 'rep/v1' as const,
      capturedAt: new Date().toISOString(),
      url: sanitizeUrl(rt.session.url),
      textSummary: summary,
      tables: tables ?? [],
    }
    const serialized = JSON.stringify(payload, null, 2)
    const sha256 = createHash('sha256').update(serialized, 'utf8').digest('hex')
    const evidencePath = path.join(this.#evidenceDir, `${sessionId}-${sha256.slice(0, 12)}.rep-v1.json`)
    await writeFile(evidencePath, serialized, { encoding: 'utf8', mode: 0o600 })
    return { ...payload, sha256, evidencePath }
  }

  async close(sessionId: string): Promise<{ closed: boolean; sessionId: string; profileCleaned: boolean }> {
    const rt = this.#sessions.get(sessionId)
    if (!rt) return { closed: false, sessionId, profileCleaned: false }
    this.#sessions.delete(sessionId)
    activeProfilesForExit.delete(sessionId)

    try {
      rt.cdp?.close()
    } catch {
      // ignore
    }
    if (rt.child && !rt.child.killed) {
      try {
        const exitPromise = new Promise<void>((resolve) => {
          rt.child!.once('exit', () => resolve())
          setTimeout(() => resolve(), 1200)
        })
        if (process.platform === 'win32' && rt.child.pid) {
          try { spawn('taskkill.exe', ['/F', '/T', '/PID', String(rt.child.pid)], { windowsHide: true, stdio: 'ignore' }).unref() } catch { /* ignore */ }
        }
        rt.child.kill('SIGKILL')
        await exitPromise
      } catch {
        // ignore
      }
    }

    let profileCleaned = false
    if (this.#config.isolatedProfile !== false) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        try {
          await rm(rt.session.profileDir, { recursive: true, force: true })
        } catch {
          // retry after Windows releases file handles
        }
        if (!existsSync(rt.session.profileDir)) {
          profileCleaned = true
          break
        }
        await new Promise((r) => setTimeout(r, 150))
      }
    }
    return { closed: true, sessionId, profileCleaned }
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

  #requireSession(sessionId: string): RuntimeSession {
    const rt = this.#sessions.get(sessionId)
    if (!rt) {
      throw new BrowserGateError('E_BROWSER_SESSION_NOT_FOUND', `Unknown browser session: ${sessionId}`)
    }
    return rt
  }
}
