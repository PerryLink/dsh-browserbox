export type BrowserActionKind = 'click' | 'type' | 'select' | 'scroll' | 'submit' | 'download' | 'delete'

export interface BrowserSession {
  sessionId: string
  url: string
  profileDir: string
  executablePath: string
  pid?: number
  openedAt: string
}

export interface AriaNode {
  ref: string
  role: string
  name: string
  value?: string
  children?: AriaNode[]
}

export interface BrowserSnapshot {
  sessionId: string
  url: string
  title: string
  ariaTree: string
  bytes: number
}

export interface RepV1EvidenceBundle {
  schema: 'rep/v1'
  capturedAt: string
  url: string
  sha256: string
  evidencePath: string
  textSummary: string
  tables: string[][][]
}

export interface ApprovalGate {
  request(params: {
    action: string
    summary: string
    details: Record<string, unknown>
  }): Promise<{ approved: boolean; reason?: string }>
}

export interface BrowserGateConfig {
  enabled: boolean
  readOnly: boolean
  isolatedProfile: boolean
  maxSnapshotBytes: number
  allowedDomains: string[]
  evidenceDir?: string
}

export const DEFAULT_BROWSER_GATE_CONFIG: BrowserGateConfig = {
  enabled: true,
  readOnly: true,
  isolatedProfile: true,
  maxSnapshotBytes: 4096,
  allowedDomains: [],
}

export class BrowserGateError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(`${code}: ${message}`)
    this.name = 'BrowserGateError'
    this.code = code
  }
}
