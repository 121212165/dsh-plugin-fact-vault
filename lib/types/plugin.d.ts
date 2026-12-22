/**
 * dsh wiring for fact-vault: a cross-session notepad. /fact save|find|list|rm
 * in any session, plus the fact_find tool so the agent can recall facts itself.
 */
import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import { type Fact } from './library.ts';
export declare const name = "fact-vault";
export declare const inject: string[];
export interface Config {
    enabled: boolean;
    libraryPath?: string;
    limit: number;
}
export declare const Config: Schema<Schemastery.ObjectS<NoInfer<{
    enabled: Schema<boolean, boolean, "defined">;
    libraryPath: Schema<string, string, "plain">;
    limit: Schema<number, number, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    enabled: Schema<boolean, boolean, "defined">;
    libraryPath: Schema<string, string, "plain">;
    limit: Schema<number, number, "defined">;
}>>, "plain">;
export declare function expandHome(path: string): string;
/** Turn filesystem path failures into a readable message instead of a raw
 * EISDIR/ENOTDIR/EEXIST dump in command and tool output. */
export declare function formatStoreError(error: unknown, libraryPath: string): string;
export declare const LOCK_TIMEOUT_MS = 400;
export declare const LOCK_STALE_MS = 5000;
/** Exclusive-create advisory lock, identical to pinboard's helper (family
 * mutate pattern): spin, take over a stale, degrade to unlocked saves. */
export declare function acquireLock(lockPath: string): boolean;
export declare class FactStore {
    readonly path: string;
    /** set by apply() so lock degradation is visible in the plugin log */
    warn?: (message: string) => void;
    constructor(libraryPath: string | undefined);
    readWithStats(): {
        items: Fact[];
        skipped: number;
    };
    load(): Fact[];
    private writeRaw;
    save(items: Fact[]): void;
    /** Append-only save: two processes saving concurrently each keep their line,
     * where a load-modify-rewrite race would silently drop one side's fact. */
    append(item: Fact): void;
    /** Remove every valid fact whose id matches, rewriting atomically while
     * copying malformed lines (and their original line endings) verbatim. A
     * missing id or missing library never rewrites or creates the file. */
    removeById(id: string): {
        removed: Fact | null;
        skipped: number;
    };
    /** The one write path for id-allocating mutations: load nextId and append
     * under the lock, so concurrent processes do not mint duplicate ids. */
    mutate<T>(fn: (view: {
        load(): Fact[];
        append(item: Fact): void;
        save(items: Fact[]): void;
    }) => T): T;
}
export declare function apply(ctx: Context, config: Config): void;
//# sourceMappingURL=plugin.d.ts.map