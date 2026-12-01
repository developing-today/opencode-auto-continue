import type { Plugin } from "@opencode-ai/plugin";
export declare const DEFAULT_ERROR_PATTERNS: string[];
export declare const DEFAULT_EXCLUDE_PATTERNS: string[];
/**
 * Default configuration values.
 */
export declare const DEFAULTS: Config;
export interface Config {
    throttleMs: number;
    delayMs: number;
    maxConsecutive: number;
    enabled: boolean;
    updateThrottleMs: number;
    offlineMode: boolean;
    errorPatterns: string[];
    excludePatterns: string[];
}
export declare function isRetryableError(error: unknown, config: Config): boolean;
declare const plugin: Plugin;
export default plugin;
//# sourceMappingURL=index.d.ts.map