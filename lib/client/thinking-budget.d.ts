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
import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { SettingsNamespaceView, SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client';
import type { ReasoningEffortTranslate } from './locales.js';
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface SlotMap {
        /**
         * The Models page's provider-card seat, declared by
         * `@deepseek-ai/dsh-client-ui-settings-models` (`slot-contract.ts`). That
         * package is not a dependency here, so the declaration is restated with
         * the owner fields this seat reads.
         */
        'settings.models.provider-card': {
            kind: 'keyed';
            scope: 'root';
            owner: ProviderCardOwnerProps;
        };
    }
}
/** Owner share of one provider-card occurrence, as the Models page dispatches it. */
export interface ProviderCardOwnerProps {
    /** The card's directory row: route id, display name, settings namespace and path. */
    readonly provider: ProviderCardFacts & {
        readonly displayName: string;
    };
    /** Whether any layer configures this provider. */
    readonly configured: boolean;
    /** Whether the route's api-key credential is configured. */
    readonly keyConfigured: boolean;
}
/** The provider-card seat this module fills, keyed by the pi-ai adapter's namespace. */
export declare const PROVIDER_CARD_SLOT = "settings.models.provider-card";
/** Key the Models page dispatches for routes the pi-ai adapter serves. */
export declare const PI_AI_NS = "llm-pi-ai";
/**
 * pi-ai thinking formats that work without a companion field. `baseten` and
 * `chat-template` need argument maps, so they are shown only when already set.
 */
export declare const THINKING_FORMATS: readonly ["openai", "deepseek", "qwen", "qwen-chat-template", "zai", "openrouter", "together", "string-thinking"];
/** Request fields pi-ai can carry the thinking budget in. */
export declare const BUDGET_FIELDS: readonly ["thinking_budget", "thinking_token_budget", "thinking_budget_tokens"];
/** Values a self-hosted DeepSeek route needs (see the module note). */
export declare const SELF_HOSTED_DEEPSEEK: {
    readonly thinkingFormat: "openai";
    readonly supportsReasoningEffort: true;
    readonly thinkingTokenBudgetField: "thinking_budget";
};
/** Compat edit for one model: a value sets the key, `undefined` removes it. */
export type CompatChange = Readonly<Record<string, string | boolean | undefined>>;
/** What one settings read answered. */
export type DescribeOutcome = {
    readonly ok: true;
    readonly writable: boolean;
    readonly namespaces: readonly SettingsNamespaceView[];
} | {
    readonly ok: false;
    readonly message: string;
};
/** What one fenced write answered. */
export type WriteOutcome = {
    readonly kind: 'written';
    readonly view: SettingsNamespaceView;
} | {
    readonly kind: 'conflict';
} | {
    readonly kind: 'refused';
    readonly message: string;
};
/** The settings operations the seat performs, bound to the Client Remote by `apply`. */
export interface ThinkingBudgetSettings {
    describe(): Promise<DescribeOutcome>;
    mutate(ns: string, ops: SettingsPathOpView[], expectedRevision: number): Promise<WriteOutcome>;
    /** Subscribe to namespace changes; returns the unsubscribe. */
    onUpdated(listener: (ns: string) => void): () => void;
}
/**
 * Bind the seat's settings operations to the Client Remote's `settings`
 * namespace (the same `mutate` the Models page writes through) and its
 * change event.
 */
export declare function bindThinkingBudgetSettings(ctx: ClientContext): ThinkingBudgetSettings;
/** The directory-row facts the seat reads from the Models page's owner props. */
export interface ProviderCardFacts {
    readonly provider: string;
    readonly settingsNs: string;
    readonly settingsPath: readonly string[];
}
/** One declared model as the seat edits it. */
export interface BudgetRow {
    /** Position in the route's user-layer `models` list: the write path segment. */
    readonly index: number;
    readonly id: string;
    readonly label: string;
    readonly compat: Readonly<Record<string, unknown>> | undefined;
    readonly thinkingFormat: string | undefined;
    readonly budgetField: string | undefined;
    /** `supportsThinkingTokenBudget` without an explicit field: pi-ai sends `thinking_token_budget`. */
    readonly budgetAlias: boolean;
}
/** The route facts the seat renders from. */
export interface RouteFacts {
    readonly api: string | undefined;
    readonly baseURL: string | undefined;
    readonly rows: readonly BudgetRow[];
}
/** Whether a base URL names a self-hosted endpoint: loopback, private LAN, `.local`/`.internal`, or an IPv6 literal. */
export declare function isSelfHostedEndpoint(baseURL: string | undefined): boolean;
/**
 * Read the route's resolved protocol and address, and the models its user
 * layer declares (only those have a stable path to write under).
 */
export declare function routeFacts(view: SettingsNamespaceView, settingsPath: readonly string[]): RouteFacts;
/**
 * Path ops that apply `change` to one model's compat, naming only keys whose
 * value moves. A compat block left empty is removed whole.
 */
export declare function compatOps(settingsPath: readonly string[], row: BudgetRow, change: CompatChange): SettingsPathOpView[];
/** The self-hosted DeepSeek values a row still lacks, or `undefined` when they do not apply or are all set. */
export declare function deepSeekSuggestion(row: BudgetRow, baseURL: string | undefined): CompatChange | undefined;
export interface ThinkingBudgetSeatProps {
    readonly provider: ProviderCardFacts;
    readonly configured: boolean;
    readonly settings: ThinkingBudgetSettings;
    readonly t: ReasoningEffortTranslate;
}
/** The seat: renders nothing until the route declares models on an `openai-completions` profile. */
export declare function ThinkingBudgetSeat({ provider, configured, settings, t }: ThinkingBudgetSeatProps): import("react").JSX.Element | null;
