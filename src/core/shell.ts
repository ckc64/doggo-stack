// Reading a shell command line the way the guard needs it (S-029): as the simple commands it runs, each as its words,
// with the files it redirects output to. Prefix matching is not enough (ARCHITECTURE section 10): `git -C . push` is a
// push, so is `cd x && git push`, and so is `bash -c "git push"`.
//
// This is a reader for a safety check, not a shell. It follows quoting, escapes, operators, subshells, command
// substitution, here documents and `sh -c`, and it errs towards finding a command. Anything it cannot follow, such as
// a variable used as a command name, is beyond it: the platform's sandbox is the real boundary (TD-15).

export interface SimpleCommand {
  // The program and its arguments, quotes removed, wrappers such as `sudo` and `env` still in place.
  words: string[];
  // Where it sends output with `>`, `>>`, `>|` or `&>`.
  writes: string[];
}

// Deeper nesting than this is not followed. A real command line never comes near it.
const MAX_DEPTH = 8;
// Programs that run a command line given with -c: the shells, and `script`, which runs one at a terminal.
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish", "script"]);

class Reader {
  private i = 0;
  private word: string | null = null;
  private current: SimpleCommand = { words: [], writes: [] };
  private heredocs: { tag: string; tabs: boolean }[] = [];
  readonly found: SimpleCommand[] = [];

  private readonly text: string;
  private readonly depth: number;

  constructor(text: string, depth: number) {
    this.text = text;
    this.depth = depth;
  }

  read(): SimpleCommand[] {
    const text = this.text;
    while (this.i < text.length) {
      const c = text[this.i] as string;
      const next = text[this.i + 1];
      if (c === " " || c === "\t") {
        this.endWord();
        this.i += 1;
      } else if (c === "\n") {
        this.endCommand();
        this.i += 1;
        this.skipHeredocs();
      } else if (c === "\\") {
        // A backslash before a line ending joins the lines. Before anything else it makes that character plain.
        if (next === "\n") this.i += 2;
        else {
          this.add(next ?? "");
          this.i += 2;
        }
      } else if (c === "'") {
        const end = text.indexOf("'", this.i + 1);
        this.add(end < 0 ? text.slice(this.i + 1) : text.slice(this.i + 1, end));
        this.i = end < 0 ? text.length : end + 1;
      } else if (c === '"') this.doubleQuoted();
      else if (c === "`") {
        const end = this.closingBacktick(this.i + 1);
        this.nested(text.slice(this.i + 1, end));
        this.add("");
        this.i = Math.min(end + 1, text.length);
      } else if (c === "$" && next === "(") this.substitution();
      else if ((c === "<" || c === ">") && next === "(") {
        // Process substitution: a command of its own.
        this.i += 1;
        this.substitution();
      } else if (c === "#" && this.word === null) {
        while (this.i < text.length && text[this.i] !== "\n") this.i += 1;
      } else if (c === ">" || c === "<" || (c === "&" && next === ">")) this.redirect();
      else if (c === ";" || c === "|" || c === "&" || c === "(" || c === ")" || c === "{" || c === "}") {
        // `{` and `}` only group when they stand alone, as in `{ a; b; }`. Inside a word they are plain.
        if ((c === "{" || c === "}") && !this.standsAlone()) {
          this.add(c);
          this.i += 1;
          continue;
        }
        this.endCommand();
        this.i += 1;
      } else {
        this.add(c);
        this.i += 1;
      }
    }
    this.endCommand();
    return this.found;
  }

  private standsAlone(): boolean {
    const after = this.text[this.i + 1];
    return this.word === null && (after === undefined || /[\s;]/.test(after));
  }

  private add(piece: string): void {
    this.word = (this.word ?? "") + piece;
  }

  private endWord(): void {
    if (this.word !== null) this.current.words.push(this.word);
    this.word = null;
  }

  private endCommand(): void {
    this.endWord();
    const command = this.current;
    this.current = { words: [], writes: [] };
    if (command.words.length === 0 && command.writes.length === 0) return;
    this.found.push(command);
    // `sh -c "<script>"` and `eval <words>` run a command line of their own, also behind a wrapper such as `sudo`.
    const { name: program, args: rest } = unwrap(command.words);
    if (SHELLS.has(program)) {
      const flag = rest.findIndex((word) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(word));
      const script = flag >= 0 ? rest[flag + 1] : undefined;
      if (script !== undefined) this.nested(script);
    } else if (program === "eval") this.nested(rest.join(" "));
  }

  private nested(text: string): void {
    if (this.depth >= MAX_DEPTH) throw new Error("the command line nests too deeply to be read");
    this.found.push(...new Reader(text, this.depth + 1).read());
  }

  private closingBacktick(from: number): number {
    let at = from;
    while (at < this.text.length && this.text[at] !== "`") at += this.text[at] === "\\" ? 2 : 1;
    return at;
  }

  // `$( ... )`, read to its closing parenthesis and read as a command line of its own. `$(( ... ))` is arithmetic.
  private substitution(): void {
    const text = this.text;
    const arithmetic = text[this.i + 2] === "(";
    let at = this.i + (arithmetic ? 3 : 2);
    let open = arithmetic ? 2 : 1;
    const start = at;
    while (at < text.length && open > 0) {
      const c = text[at];
      if (c === "\\") at += 1;
      else if (c === "'") {
        const end = text.indexOf("'", at + 1);
        at = end < 0 ? text.length : end;
      } else if (c === "(") open += 1;
      else if (c === ")") open -= 1;
      at += 1;
    }
    if (!arithmetic) this.nested(text.slice(start, open > 0 ? at : at - 1));
    this.add("");
    this.i = at;
  }

  private doubleQuoted(): void {
    const text = this.text;
    this.i += 1;
    let piece = "";
    while (this.i < text.length && text[this.i] !== '"') {
      const c = text[this.i] as string;
      if (c === "\\" && this.i + 1 < text.length) {
        const after = text[this.i + 1] as string;
        piece += '"\\$`\n'.includes(after) ? (after === "\n" ? "" : after) : c + after;
        this.i += 2;
      } else if (c === "$" && text[this.i + 1] === "(") {
        this.add(piece);
        piece = "";
        this.substitution();
      } else if (c === "`") {
        const end = this.closingBacktick(this.i + 1);
        this.nested(text.slice(this.i + 1, end));
        this.i = Math.min(end + 1, text.length);
      } else {
        piece += c;
        this.i += 1;
      }
    }
    this.add(piece);
    this.i += 1;
  }

  private redirect(): void {
    const text = this.text;
    // A file descriptor number written just before the operator belongs to it, as in `2>`.
    if (this.word !== null && /^\d+$/.test(this.word)) this.word = null;
    this.endWord();
    const operator = /^(&>>|&>|>>|>\||>&|<<<|<<-|<<|<&|<>|>|<)/.exec(text.slice(this.i))?.[1] ?? text[this.i] ?? "";
    this.i += operator.length;
    while (text[this.i] === " " || text[this.i] === "\t") this.i += 1;
    const target = this.targetWord();
    if (operator === "<<" || operator === "<<-") {
      this.heredocs.push({ tag: target, tabs: operator === "<<-" });
      return;
    }
    const output = operator.includes(">") && operator !== ">&";
    // `>&2` and `>&-` copy or close a descriptor and write no file. `>& file` is the old spelling of `&>`.
    if (operator === ">&" && target !== "" && !/^(\d+|-)$/.test(target)) this.current.writes.push(target);
    else if (output && target !== "") this.current.writes.push(target);
  }

  // The word after a redirection operator, quotes removed.
  private targetWord(): string {
    const text = this.text;
    let target = "";
    while (this.i < text.length && !/[\s;&|()<>]/.test(text[this.i] as string)) {
      const c = text[this.i] as string;
      if (c === "'" || c === '"') {
        const end = text.indexOf(c, this.i + 1);
        target += end < 0 ? text.slice(this.i + 1) : text.slice(this.i + 1, end);
        this.i = end < 0 ? text.length : end + 1;
      } else if (c === "\\") {
        target += text[this.i + 1] ?? "";
        this.i += 2;
      } else {
        target += c;
        this.i += 1;
      }
    }
    return target;
  }

  // The bodies of here documents follow the line that opened them. They are text, not commands.
  private skipHeredocs(): void {
    while (this.heredocs.length > 0) {
      const { tag, tabs } = this.heredocs.shift() as { tag: string; tabs: boolean };
      while (this.i < this.text.length) {
        const end = this.text.indexOf("\n", this.i);
        const line = this.text.slice(this.i, end < 0 ? this.text.length : end);
        this.i = end < 0 ? this.text.length : end + 1;
        if ((tabs ? line.replace(/^\t+/, "") : line) === tag) break;
      }
    }
  }
}

// Every simple command a command line runs, nested ones included. Throws when the line nests too deeply to read.
export function simpleCommands(line: string): SimpleCommand[] {
  return new Reader(line, 0).read();
}

// ---------------------------------------------------------------- the program a command runs

// Programs that run the command after them. For each, the options that take a value, so that value is not taken for
// the command.
const WRAPPERS: Record<string, string[]> = {
  sudo: ["-u", "-g", "-h", "-p", "-C", "-U", "-r", "-t", "-T", "-D", "-R"],
  doas: ["-u", "-C"],
  env: ["-u", "-C", "-S", "--unset", "--chdir", "--split-string"],
  command: [],
  builtin: [],
  exec: ["-a"],
  nohup: [],
  time: ["-f", "-o"],
  nice: ["-n", "--adjustment"],
  ionice: ["-c", "-n", "-p"],
  stdbuf: ["-i", "-o", "-e"],
  xargs: ["-I", "-n", "-P", "-L", "-d", "-E", "-s", "-a", "--max-args", "--max-procs", "--delimiter", "--arg-file"],
  npx: ["-p", "--package", "-c", "--call"],
  bunx: ["-p", "--package"],
  fvm: [],
};
// A wrapper whose first plain word is a duration, not the command.
const TAKES_DURATION = new Set(["timeout"]);
// Two word wrappers: `pnpm exec x`, `uv run x`.
const RUNNERS: Record<string, string[]> = {
  pnpm: ["exec", "dlx"],
  yarn: ["dlx", "exec"],
  npm: ["exec"],
  uv: ["run"],
  poetry: ["run"],
  pipenv: ["run"],
  bundle: ["exec"],
};

export const programName = (word: string) => (word.split("/").at(-1) ?? "").replace(/^\\/, "");

// The program a simple command runs and its arguments: assignments such as `A=1` dropped, and wrappers such as
// `sudo`, `env`, `timeout` and `npx` looked through, as often as they are stacked.
export function unwrap(words: string[]): { name: string; args: string[] } {
  let rest = [...words];
  for (let guard = 0; guard < 16; guard += 1) {
    while (rest.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(rest[0] as string)) rest = rest.slice(1);
    const name = programName(rest[0] ?? "");
    // `fvm spawn <version> ...` runs that version of flutter.
    if (name === "fvm" && rest[1] === "spawn") {
      rest = ["flutter", ...rest.slice(3)];
      continue;
    }
    const options = WRAPPERS[name];
    if (options || TAKES_DURATION.has(name)) {
      let at = 1;
      while (at < rest.length) {
        const word = rest[at] as string;
        if (word === "--") {
          at += 1;
          break;
        }
        if (name === "env" && /^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) at += 1;
        else if (word.startsWith("-")) at += options?.includes(word) ? 2 : 1;
        else break;
      }
      if (TAKES_DURATION.has(name)) at += 1;
      rest = rest.slice(at);
      continue;
    }
    const runner = RUNNERS[name];
    if (runner && rest[1] !== undefined && runner.includes(rest[1])) {
      rest = rest.slice(2);
      if (rest[0] === "--") rest = rest.slice(1);
      continue;
    }
    // `python -m pip ...` is pip.
    if (/^python(\d(\.\d+)?)?$/.test(name) && rest[1] === "-m" && rest[2] !== undefined) {
      rest = rest.slice(2);
      continue;
    }
    return { name, args: rest.slice(1) };
  }
  return { name: programName(rest[0] ?? ""), args: rest.slice(1) };
}

// Options git takes before its subcommand that take a value of their own.
const GIT_VALUE_OPTIONS = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
  "--config-env",
]);

// A git command's subcommand and its arguments, past git's own options, so `git -C . push` is a push.
export function gitCommand(args: string[]): { sub: string; args: string[] } | null {
  let at = 0;
  while (at < args.length) {
    const word = args[at] as string;
    if (GIT_VALUE_OPTIONS.has(word)) at += 2;
    else if (word.startsWith("-")) at += 1;
    else return { sub: word, args: args.slice(at + 1) };
  }
  return null;
}

// Short options written together, as in `-rf`, and long ones, up to `--`.
export function flagsOf(args: string[]): { short: Set<string>; long: Set<string>; plain: string[] } {
  const short = new Set<string>();
  const long = new Set<string>();
  const plain: string[] = [];
  let ended = false;
  for (const arg of args) {
    if (ended || arg === "-" || !arg.startsWith("-")) plain.push(arg);
    else if (arg === "--") ended = true;
    else if (arg.startsWith("--")) long.add(arg.split("=")[0] as string);
    else for (const letter of arg.slice(1)) short.add(letter);
  }
  return { short, long, plain };
}
