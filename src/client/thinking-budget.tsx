/**
 * Thinking-budget seat on the Models page's pi-ai provider cards.
 *
 * DSH's pi-ai adapter reads two per-model compat fields on
 * `openai-completions` routes: `thinkingFormat` (the request dialect that
 * carries the reasoning switch and effort) and `thinkingTokenBudgetField` (the
 * top-level request field that carries the budget pi-ai derives from the
 * selected level). The native model editor offers neither and points users at
 * `cordis.patch.yml`. This seat renders both as selects, one row per model the
 * route declares in the user layer, and writes only the changed compat keys
 * through `remote.settings.mutate`, fenced by the revision it read, so a
 * concurrent edit is refused instead of overwritten.
 *
 * A self-hosted DeepSeek server (loopback, private LAN, `.local`) ignores the
 * official `thinking: {type: "disabled"}` object and reads the OpenAI dialect
 * (`reasoning_effort`, with `none` as off, and `thinking_budget`); rows in that
 * case offer those values with one click.
 *
 * @module dsh-reasoning-effort/client/thinking-budget
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SettingsNamespaceView, SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ReasoningEffortTranslate } from './locales.js'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /**
     * The Models page's provider-card seat, declared by
     * `@deepseek-ai/dsh-client-ui-settings-models` (`slot-contract.ts`). That
     * package is not a dependency here, so the declaration is restated with
     * the owner fields this seat reads.
     */
    'settings.models.provider-card': { kind: 'keyed'; scope: 'root'; owner: ProviderCardOwnerProps }
  }
}

/** Owner share of one provider-card occurrence, as the Models page dispatches it. */
export interface ProviderCardOwnerProps {
  /** The card's directory row: route id, display name, settings namespace and path. */
  readonly provider: ProviderCardFacts & { readonly displayName: string }
  /** Whether any layer configures this provider. */
  readonly configured: boolean
  /** Whether the route's api-key credential is configured. */
  readonly keyConfigured: boolean
}

/** The provider-card seat this module fills, keyed by the pi-ai adapter's namespace. */
export const PROVIDER_CARD_SLOT = 'settings.models.provider-card'
/** Key the Models page dispatches for routes the pi-ai adapter serves. */
export const PI_AI_NS = 'llm-pi-ai'
/** The only pi-ai protocol whose compat gate takes both fields. */
const COMPAT_PROTOCOL = 'openai-completions'

/**
 * pi-ai thinking formats that work without a companion field. `baseten` and
 * `chat-template` need argument maps, so they are shown only when already set.
 */
export const THINKING_FORMATS = [
  'openai', 'deepseek', 'qwen', 'qwen-chat-template', 'zai', 'openrouter', 'together', 'string-thinking',
] as const
/** Request fields pi-ai can carry the thinking budget in. */
export const BUDGET_FIELDS = ['thinking_budget', 'thinking_token_budget', 'thinking_budget_tokens'] as const

/** Values a self-hosted DeepSeek route needs (see the module note). */
export const SELF_HOSTED_DEEPSEEK = {
  thinkingFormat: 'openai',
  supportsReasoningEffort: true,
  thinkingTokenBudgetField: 'thinking_budget',
} as const

/** Compat edit for one model: a value sets the key, `undefined` removes it. */
export type CompatChange = Readonly<Record<string, string | boolean | undefined>>

/** What one settings read answered. */
export type DescribeOutcome =
  | { readonly ok: true; readonly writable: boolean; readonly namespaces: readonly SettingsNamespaceView[] }
  | { readonly ok: false; readonly message: string }

/** What one fenced write answered. */
export type WriteOutcome =
  | { readonly kind: 'written'; readonly view: SettingsNamespaceView }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'refused'; readonly message: string }

/** The settings operations the seat performs, bound to the Client Remote by `apply`. */
export interface ThinkingBudgetSettings {
  describe(): Promise<DescribeOutcome>
  mutate(ns: string, ops: SettingsPathOpView[], expectedRevision: number): Promise<WriteOutcome>
  /** Subscribe to namespace changes; returns the unsubscribe. */
  onUpdated(listener: (ns: string) => void): () => void
}

/**
 * Bind the seat's settings operations to the Client Remote's `settings`
 * namespace (the same `mutate` the Models page writes through) and its
 * change event.
 */
export function bindThinkingBudgetSettings(ctx: ClientContext): ThinkingBudgetSettings {
  return {
    describe: async () => {
      const response = await ctx.remote.settings.describe()
      return response.ok
        ? { ok: true, writable: response.value.writable, namespaces: response.value.namespaces }
        : { ok: false, message: response.error.message }
    },
    mutate: async (ns, ops, expectedRevision) => {
      const response = await ctx.remote.settings.mutate(ns, ops, expectedRevision)
      if (response.ok) return { kind: 'written', view: response.value }
      return response.error.code === 'settings/conflict'
        ? { kind: 'conflict' }
        : { kind: 'refused', message: response.error.message }
    },
    onUpdated: listener => ctx.remote.$on('settings/document-updated', ns => { listener(ns) }),
  }
}

/** The directory-row facts the seat reads from the Models page's owner props. */
export interface ProviderCardFacts {
  readonly provider: string
  readonly settingsNs: string
  readonly settingsPath: readonly string[]
}

/** One declared model as the seat edits it. */
export interface BudgetRow {
  /** Position in the route's user-layer `models` list: the write path segment. */
  readonly index: number
  readonly id: string
  readonly label: string
  readonly compat: Readonly<Record<string, unknown>> | undefined
  readonly thinkingFormat: string | undefined
  readonly budgetField: string | undefined
  /** `supportsThinkingTokenBudget` without an explicit field: pi-ai sends `thinking_token_budget`. */
  readonly budgetAlias: boolean
}

/** The route facts the seat renders from. */
export interface RouteFacts {
  readonly api: string | undefined
  readonly baseURL: string | undefined
  readonly rows: readonly BudgetRow[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function at(value: unknown, path: readonly string[]): unknown {
  return path.reduce<unknown>((node, key) => isRecord(node) ? node[key] : undefined, value)
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Whether a base URL names a self-hosted endpoint: loopback, private LAN, `.local`/`.internal`, or an IPv6 literal. */
export function isSelfHostedEndpoint(baseURL: string | undefined): boolean {
  if (baseURL === undefined || baseURL.length === 0) return false
  let host: string
  try {
    host = new URL(baseURL).hostname.toLowerCase()
  } catch {
    return false
  }
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return true
  if (/^(127\.|10\.|192\.168\.)/u.test(host)) return true
  if (/^172\.(1[6-9]|2[0-9]|3[01])\./u.test(host)) return true
  return host.includes(':')
}

/**
 * Read the route's resolved protocol and address, and the models its user
 * layer declares (only those have a stable path to write under).
 */
export function routeFacts(view: SettingsNamespaceView, settingsPath: readonly string[]): RouteFacts {
  const profile = at(view.value, settingsPath)
  const declared = at(view.user, [...settingsPath, 'models'])
  const rows: BudgetRow[] = []
  if (Array.isArray(declared)) {
    for (const [index, model] of declared.entries()) {
      if (!isRecord(model)) continue
      const id = text(model.id)
      if (id === undefined) continue
      const compat = isRecord(model.compat) ? model.compat : undefined
      const budgetField = text(compat?.thinkingTokenBudgetField)
      rows.push({
        index,
        id,
        label: text(model.name) ?? id,
        compat,
        thinkingFormat: text(compat?.thinkingFormat),
        budgetField,
        budgetAlias: budgetField === undefined && compat?.supportsThinkingTokenBudget === true,
      })
    }
  }
  return {
    api: isRecord(profile) ? text(profile.api) : undefined,
    baseURL: isRecord(profile) ? text(profile.baseURL) : undefined,
    rows,
  }
}

/**
 * Path ops that apply `change` to one model's compat, naming only keys whose
 * value moves. A compat block left empty is removed whole.
 */
export function compatOps(settingsPath: readonly string[], row: BudgetRow, change: CompatChange): SettingsPathOpView[] {
  const base = [...settingsPath, 'models', String(row.index), 'compat']
  const current = row.compat ?? {}
  const after: Record<string, unknown> = { ...current }
  for (const [key, value] of Object.entries(change)) {
    if (value === undefined) Reflect.deleteProperty(after, key)
    else after[key] = value
  }
  if (Object.keys(after).length === 0) return row.compat === undefined ? [] : [{ op: 'unset', path: base }]
  const ops: SettingsPathOpView[] = []
  for (const [key, value] of Object.entries(change)) {
    const present = Object.hasOwn(current, key)
    if (value === undefined) {
      if (present) ops.push({ op: 'unset', path: [...base, key] })
    } else if (!present || current[key] !== value) {
      ops.push({ op: 'set', path: [...base, key], value })
    }
  }
  return ops
}

/** The self-hosted DeepSeek values a row still lacks, or `undefined` when they do not apply or are all set. */
export function deepSeekSuggestion(row: BudgetRow, baseURL: string | undefined): CompatChange | undefined {
  if (!/deepseek/iu.test(row.id) || !isSelfHostedEndpoint(baseURL)) return undefined
  const compat = row.compat ?? {}
  const satisfied = Object.entries(SELF_HOSTED_DEEPSEEK).every(([key, value]) => compat[key] === value)
  return satisfied ? undefined : SELF_HOSTED_DEEPSEEK
}

/** Choices for one select: the offered values, plus a stored value outside them so it is never rewritten silently. */
function choices(offered: readonly string[], stored: string | undefined): { value: string; offered: boolean }[] {
  const list = offered.map(value => ({ value, offered: true }))
  return stored === undefined || offered.includes(stored) ? list : [...list, { value: stored, offered: false }]
}

interface RowViewProps {
  readonly row: BudgetRow
  readonly baseURL: string | undefined
  readonly disabled: boolean
  readonly t: ReasoningEffortTranslate
  readonly onChange: (row: BudgetRow, change: CompatChange) => void
}

function BudgetRowView({ row, baseURL, disabled, t, onChange }: RowViewProps) {
  const formatId = useId()
  const fieldId = useId()
  const suggestion = deepSeekSuggestion(row, baseURL)
  const label = (value: string, offered: boolean) => offered ? value : t('thinkingBudget.manual', { value })
  return (
    <div className="re-tb-row" data-model={row.id}>
      <div className="re-tb-model" title={row.id}>{row.label}</div>
      <label className="re-tb-label" htmlFor={formatId}>{t('thinkingBudget.format')}</label>
      <select
        id={formatId}
        className="re-tb-select"
        data-field="thinkingFormat"
        value={row.thinkingFormat ?? ''}
        disabled={disabled}
        onChange={event => { onChange(row, { thinkingFormat: event.target.value === '' ? undefined : event.target.value }) }}
      >
        <option value="">{t('thinkingBudget.formatAuto')}</option>
        {choices(THINKING_FORMATS, row.thinkingFormat).map(choice => (
          <option key={choice.value} value={choice.value}>{label(choice.value, choice.offered)}</option>
        ))}
      </select>
      <label className="re-tb-label" htmlFor={fieldId}>{t('thinkingBudget.field')}</label>
      <select
        id={fieldId}
        className="re-tb-select"
        data-field="thinkingTokenBudgetField"
        value={row.budgetField ?? ''}
        disabled={disabled}
        onChange={event => { onChange(row, { thinkingTokenBudgetField: event.target.value === '' ? undefined : event.target.value }) }}
      >
        <option value="">{t(row.budgetAlias ? 'thinkingBudget.fieldAlias' : 'thinkingBudget.fieldNone')}</option>
        {choices(BUDGET_FIELDS, row.budgetField).map(choice => (
          <option key={choice.value} value={choice.value}>{label(choice.value, choice.offered)}</option>
        ))}
      </select>
      {suggestion !== undefined && (
        <button
          type="button"
          className="re-tb-suggest"
          data-action="suggest"
          disabled={disabled}
          title={t('thinkingBudget.suggestHint')}
          onClick={() => { onChange(row, suggestion) }}
        >
          {t('thinkingBudget.suggest')}
        </button>
      )}
    </div>
  )
}

export interface ThinkingBudgetSeatProps {
  readonly provider: ProviderCardFacts
  readonly configured: boolean
  readonly settings: ThinkingBudgetSettings
  readonly t: ReasoningEffortTranslate
}

interface LoadedView {
  readonly view: SettingsNamespaceView
  readonly writable: boolean
}

/**
 * Provider routes whose section the user expanded. The Models page remounts
 * its cards after every settings change, which would otherwise fold the
 * section after each choice.
 */
const expandedProviders = new Set<string>()

/** The seat: renders nothing until the route declares models on an `openai-completions` profile. */
export function ThinkingBudgetSeat({ provider, configured, settings, t }: ThinkingBudgetSeatProps) {
  const ns = provider.settingsNs
  const [loaded, setLoaded] = useState<LoadedView | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  // Latest read wins: an older describe never replaces a newer view.
  const generation = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    const ticket = ++generation.current
    const outcome = await settings.describe()
    if (ticket !== generation.current) return
    if (!outcome.ok) {
      setNotice(t('thinkingBudget.loadFailed', { message: outcome.message }))
      return
    }
    const view = outcome.namespaces.find(candidate => candidate.ns === ns)
    setLoaded(view === undefined ? undefined : { view, writable: outcome.writable })
  }, [settings, ns, t])

  useEffect(() => { void load() }, [load])
  useEffect(() => settings.onUpdated(updated => { if (updated === ns) void load() }), [settings, ns, load])

  const write = useCallback(async (row: BudgetRow, change: CompatChange): Promise<void> => {
    if (loaded === undefined) return
    const ops = compatOps(provider.settingsPath, row, change)
    if (ops.length === 0) return
    setBusy(true)
    setNotice(undefined)
    try {
      const outcome = await settings.mutate(ns, ops, loaded.view.revision)
      if (outcome.kind === 'written') {
        generation.current += 1
        setLoaded({ view: outcome.view, writable: loaded.writable })
      } else if (outcome.kind === 'conflict') {
        setNotice(t('thinkingBudget.conflict'))
        await load()
      } else {
        setNotice(t('thinkingBudget.refused', { message: outcome.message }))
      }
    } finally {
      setBusy(false)
    }
  }, [loaded, provider.settingsPath, settings, ns, t, load])

  if (provider.settingsPath.length === 0) return null
  if (loaded === undefined) {
    return notice === undefined ? null : <div className="re-tb" role="status">{notice}</div>
  }
  const facts = routeFacts(loaded.view, provider.settingsPath)
  if (facts.api !== COMPAT_PROTOCOL || facts.rows.length === 0) return null
  const disabled = busy || !loaded.writable || !configured
  const set = facts.rows.filter(row => row.budgetField !== undefined || row.budgetAlias).length
  return (
    <details
      className="re-tb"
      data-provider={provider.provider}
      open={expandedProviders.has(provider.provider)}
      onToggle={event => {
        if (event.currentTarget.open) expandedProviders.add(provider.provider)
        else expandedProviders.delete(provider.provider)
      }}
    >
      <summary className="re-tb-summary">
        <span className="re-tb-title">{t('thinkingBudget.title')}</span>
        <span className="re-tb-count">{t('thinkingBudget.summary', { set: String(set), total: String(facts.rows.length) })}</span>
      </summary>
      <p className="re-tb-description">{t('thinkingBudget.description')}</p>
      {!loaded.writable && <p className="re-tb-notice" role="status">{t('thinkingBudget.readOnly')}</p>}
      <div className="re-tb-rows">
        {facts.rows.map(row => (
          <BudgetRowView
            key={`${row.index}:${row.id}`}
            row={row}
            baseURL={facts.baseURL}
            disabled={disabled}
            t={t}
            onChange={(target, change) => { void write(target, change) }}
          />
        ))}
      </div>
      {busy && <p className="re-tb-notice" role="status">{t('thinkingBudget.saving')}</p>}
      {notice !== undefined && <p className="re-tb-notice" role="status">{notice}</p>}
    </details>
  )
}
