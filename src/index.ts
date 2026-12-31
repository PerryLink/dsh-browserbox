import { defineTool as baseDefineTool, type InferArgs, type ParameterSchemaSpec, type ToolDefinition, type ValueSchemaSpec } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import {
  BrowserGateError,
  DEFAULT_BROWSER_GATE_CONFIG,
  type ApprovalGate,
  type BrowserActionKind,
  type BrowserGateConfig,
} from './contracts.js'
import { BrowserGateController } from './core.js'
import { compressAriaSnapshot, isMutatingBrowserAction } from './guards.js'
import { formatSetupHintText } from './internal/setup-hint.js'
import { isFiberLive } from '@perrylink/dsh-core/runtime/lifecycle'

export * from './contracts.js'
export * from './core.js'
export * from './guards.js'
export * from './cua-fallback.js'

type TextBlock = { type: 'text'; text: string }

function defineTool<S extends ParameterSchemaSpec, R>(options: {
  name: string
  description: string
  parameters: S
  output: { schema: ValueSchemaSpec; render: (args: InferArgs<S>, value: any) => TextBlock[] }
  isConcurrencySafe?: (args: InferArgs<S>) => boolean
  execute: (args: InferArgs<S>, exec?: any) => Promise<R>
}): ToolDefinition {
  return baseDefineTool(options as never)
}

export const name = 'dsh-browserbox'
export const inject = ['tools'] as const

export interface BrowserGateContext extends Context {
  approval?: ApprovalGate
}

const text = (value: string) => [{ type: 'text' as const, text: compressAriaSnapshot(value, 8192) }]

export function createTools(controller: BrowserGateController, approval?: ApprovalGate) {
  const browserOpen = defineTool({
    name: 'browser_open',
    description: 'Open a public URL in an isolated system Edge/Chrome profile with SSRF/private-IP protection.',
    parameters: { url: { type: 'string', required: true } },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sessionId: { type: 'string' },
          url: { type: 'string' },
          profileDir: { type: 'string' },
          executablePath: { type: 'string' },
          pid: { type: 'number' },
          openedAt: { type: 'string' },
        },
      },
      render: (_args, value: { sessionId: string; url: string }) => text(`Opened ${value.url} (session ${value.sessionId})`),
    },
    async execute(args) {
      return controller.open(args.url)
    },
  })

  const browserSnapshot = defineTool({
    name: 'browser_snapshot',
    description: 'Return a compact ARIA accessibility tree snapshot (<=4 KB) instead of raw DOM.',
    parameters: { sessionId: { type: 'string', required: true } },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sessionId: { type: 'string' },
          url: { type: 'string' },
          title: { type: 'string' },
          ariaTree: { type: 'string' },
          bytes: { type: 'number' },
        },
      },
      render: (_args, value: { ariaTree: string }) => text(value.ariaTree),
    },
    async execute(args) {
      return controller.snapshot(args.sessionId)
    },
  })

  const browserAct = defineTool({
    name: 'browser_act',
    description: 'Interact with a node ref (click/type/select/scroll/submit/download/delete). Mutating actions require readOnly=false and ctx.approval.',
    parameters: {
      sessionId: { type: 'string', required: true },
      action: { type: 'string', required: true },
      ref: { type: 'string', required: true },
      value: { type: 'string' },
      targetLabel: { type: 'string' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean' },
          sessionId: { type: 'string' },
          action: { type: 'string' },
          ref: { type: 'string' },
        },
      },
      render: (_args, value: { action: string; ref: string }) => text(`Action ${value.action} on ${value.ref} completed.`),
    },
    async execute(args, exec) {
      return controller.act(
        {
          sessionId: args.sessionId,
          action: args.action as BrowserActionKind,
          ref: args.ref,
          value: args.value,
          targetLabel: args.targetLabel,
          agent: exec?.agent,
          callId: exec?.callId,
          signal: exec?.signal,
        },
        approval,
      )
    },
  })

  const browserExtract = defineTool({
    name: 'browser_extract',
    description: 'Capture page summary, tables, and SHA-256 into a REP v1 evidence bundle on disk.',
    parameters: { sessionId: { type: 'string', required: true } },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          schema: { type: 'string' },
          capturedAt: { type: 'string' },
          url: { type: 'string' },
          textSummary: { type: 'string' },
          tables: {
            type: 'array',
            items: {
              type: 'array',
              items: {
                type: 'array',
                items: { type: 'string' },
              },
            },
          },
          sha256: { type: 'string' },
          evidencePath: { type: 'string' },
        },
      },
      render: (_args, value: { evidencePath: string; sha256: string }) =>
        text(`REP v1 evidence written to ${value.evidencePath} (sha256=${value.sha256.slice(0, 12)})`),
    },
    async execute(args) {
      return controller.extractEvidence(args.sessionId)
    },
  })

  const browserClose = defineTool({
    name: 'browser_close',
    description: 'Close an active browser session and clean up its isolated temporary profile.',
    parameters: { sessionId: { type: 'string', required: true } },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          closed: { type: 'boolean' },
          sessionId: { type: 'string' },
          profileCleaned: { type: 'boolean' },
        },
      },
      render: (_args, value: { sessionId: string; closed: boolean }) =>
        text(`Session ${value.sessionId} closed=${value.closed}`),
    },
    async execute(args) {
      return controller.close(args.sessionId)
    },
  })

  return [browserOpen, browserSnapshot, browserAct, browserExtract, browserClose]
}

export async function apply(
  ctx: BrowserGateContext,
  rawConfig: Partial<BrowserGateConfig> = {},
): Promise<void> {
  const config: BrowserGateConfig = { ...DEFAULT_BROWSER_GATE_CONFIG, ...rawConfig }
  const controller = new BrowserGateController(config)
  if (!config.enabled) return

  if (!isFiberLive(ctx)) return
  const fiber = (ctx as { fiber?: { isDisposed?: boolean; signal?: AbortSignal } }).fiber

  // Layer 3 defense: tools/pre-execute hook enforces read-only gate and DSH ask flow
  ctx.on?.('tools/pre-execute', async (exec, next) => {
    if (fiber?.isDisposed || fiber?.signal?.aborted) return next()
    if (exec.name === 'browser_act') {
      const args = (exec.arguments as Record<string, unknown> | undefined) ?? {}
      const action = String(args.action ?? '') as BrowserActionKind
      const label = String(args.targetLabel ?? '')
      const ref = String(args.ref ?? '')
      if (isMutatingBrowserAction(action, label)) {
        if (config.readOnly) {
          throw new BrowserGateError(
            'E_BROWSER_PREEXEC_BLOCKED',
            formatSetupHintText({
              code: 'E_BROWSER_PREEXEC_BLOCKED',
              summary: `tools/pre-execute blocked mutating action "${action}" in readOnly mode`,
              nextAction: '若确需执行点击/输入/提交等写操作，请在插件配置中设置 readOnly: false 并配合人工审批门禁',
              yamlSnippet: 'plugins:\n  dsh-browserbox:\n    readOnly: false',
            }),
          )
        }
        return {
          kind: 'ask' as const,
          reason: `Mutating browser action "${action}" on "${label || ref}"`,
        }
      }
    }
    return next()
  })

  const approval = typeof ctx.get === 'function' ? ctx.get('approval') : ctx.approval
  const registerAll = (): Array<() => void> => {
    const disposers: Array<() => void> = []
    for (const tool of createTools(controller, approval)) {
      const dispose = ctx.tools.register(tool)
      if (typeof dispose === 'function') disposers.push(dispose)
    }
    return disposers
  }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const disposers = registerAll()
      return async () => {
        for (let i = disposers.length - 1; i >= 0; i--) disposers[i]?.()
        await controller.closeAll()
      }
    }, 'dsh-browserbox.tools')
  } else {
    registerAll()
  }
}
