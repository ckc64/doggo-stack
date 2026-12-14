// The one place where adapters are wired in. Core never imports them (TD-40): it is handed this list.
import { claudeCode } from "../adapters/claude-code/index.ts";
import type { Adapter } from "../core/adapter.ts";

export const adapters: Adapter[] = [claudeCode];

// The settings files of every agent DOGGO Stack knows, which a person must see changed before Done (TD-47 item 64).
export const agentSettings: readonly string[] = adapters.flatMap((adapter) => adapter.settings);
