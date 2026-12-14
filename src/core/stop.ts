// The stop gate (S-030, TD-13, ARCHITECTURE section 6): while a loop is armed, a stop is held back when the router
// still names an action the agent can take, so that a run does not end half way. It never traps anyone. It is
// silent with no loop armed, it lets the session end at stop, finished, wait and any action that is a person's, and
// it fails open. `doggo-stack loop pause` disarms it, and the agent's own limit on continuations stays in force.
import { cli, givesCommand } from "./command.ts";
import type { RunMode } from "./config.ts";
import { pauseCommand } from "./loop.ts";
import type { Action } from "./router.ts";

// A held stop's reason is read by the agent at every hold, so it is kept short.
export const STOP_REASON_TOKENS = 100;
const ENDS = new Set(["stop", "finished", "wait"]);

// True when a message ends by asking the person something. In human in the loop mode that is how the agent asks
// before going on (TD-34), so a stop that asks is let through.
export function asksPerson(message: string): boolean {
  const end = message.trim().replace(/[\s*_`"')\]]+$/, "");
  return end.endsWith("?");
}

// Why the stop is held, or null to let the session end. `lastMessage` is what the agent said last, when known.
export function holdReason(action: Action, mode: RunMode, lastMessage: string | null): string | null {
  if (action.who === "person" || ENDS.has(action.action)) return null;
  // In human in the loop mode a person is there. A stop that asks them, or one whose words are not known, ends.
  if (mode === "hitl" && (lastMessage === null || asksPerson(lastMessage))) return null;
  const subject = action.story ? ` ${action.story}` : "";
  const head = `The armed loop has an action left: ${action.action}${subject}.`;
  const run = action.command ? ` Run: \`${action.command}\`.` : "";
  const next = `\`${cli("next")}\``;
  const ask = " Ask the person before you go on, and end your message with the question.";
  const end = ` To end the run instead: \`${pauseCommand()}\`.`;
  const budget = STOP_REASON_TOKENS * 3;
  let fixed = `${head}${run}${mode === "hitl" ? ask : ` Take it, then ask ${next} again.${end}`}`;
  // What to do, in words, fills what the budget leaves. It matters more than being told to ask again, which the next
  // hold does anyway, so that goes first when both do not fit.
  if (mode !== "hitl" && fixed.length + 1 + action.do.length > budget) fixed = `${head}${run}${end}`;
  const room = budget - fixed.length - 1;
  // A command is given whole or not at all. One too long for the budget, or in words that are, as a review's command
  // is, is left for `next` to give.
  if (fixed.length > budget || (action.do.length > room && givesCommand(action.do)))
    return `${head} ${next} gives its command.${mode === "hitl" ? ask : ` Take it, then ask again.${end}`}`;
  const todo = cutWords(action.do, room);
  return todo ? `${head} ${todo}${fixed.slice(head.length)}` : fixed;
}

// As many whole sentences of a text as fit, so that none loses its end. When not even the first does, it is cut at a
// word, and nothing is given where that would leave only a few.
function cutWords(text: string, most: number): string {
  if (text.length <= most) return text;
  const sentences = /^.*[.!?](?=\s)/s.exec(text.slice(0, Math.max(0, most) + 1))?.[0];
  if (sentences) return sentences;
  return most > 20 ? `${text.slice(0, most - 3).replace(/\s+\S*$/, "")}...` : "";
}
