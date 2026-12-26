# pi

[pi](https://pi.dev) is the AI agent in the terminal. You describe what you want; it reads files, edits them and runs
commands. This setup adds vim keys, subagents, skills and the `/rpi` flow.

| Document | Read it for |
|---|---|
| this page | daily use: keys, conversations, subagents, skills, troubleshooting |
| [rpi.md](rpi.md) | bigger changes with `/rpi`, overnight runs, Ralph loops |
| [pi-models.md](pi-models.md) | which model does what, logins, cost, `orchestra.json` |
| [getting-started.md](getting-started.md) | how pi works together with tmux and nvim, how to ask well |

## Start here

```bash
dev                # nvim + pi in tmux, for the current project
pi                 # or only pi
pi --continue      # go on with the last session of this folder
```

Once per machine: `/login` → Anthropic.

1. Type a request, `Enter`. `Shift+Enter` (kitty) or `\` then `Enter` makes a new line.
2. While pi works: `Enter` sends a correction that it reads at the next step, `Alt+Enter` queues something for
   afterwards, `Esc` `Esc` stops it.
3. Read the answer: `Alt+U` / `Alt+D` scroll, `Ctrl+O` shows full command output, `Alt+>` goes back to the end.
4. Check the changes in nvim: `Space g v` ([how to review](nvim.md#reviewing-ai-changes)). pi does not ask before it runs commands or edits files, so work in a git
   repository.
5. Next topic: `/new`.

| Command | What it does |
|---|---|
| `/new`, `/resume`, `/name` | new session, open an old one, give this one a name |
| `/model` (`Alt+M`), `/thinking` (`Shift+Tab`) | choose the model / how much it thinks |
| `/tree` | go back to an earlier message and try another way; `/fork` does it in a new session |
| `/compact` | shorten a long conversation (pi also does it by itself) |
| `/skill:<name> <request>` | use a skill |
| `/rpi`, `/orchestra`, `/agents`, `/tps` | the flow, models per role, subagent reports, speed |
| `/commit [hint]` | commit the current changes, split by topic, brief messages, no push (`pi/prompts/commit.md`) |
| `/handoff [next task]` | write a one-page note for a new session or another model ([`handoff`](../pi/skills/handoff/README.md)) |
| `/cost` | what this session cost, per role, model and subagent call |
| `/reload` | load changed skills, keys and extensions |
| `/hotkeys`, `/session` | all active keys / tokens and cost of this session |
| `!command` / `!!command` | run a shell command, with / without showing the output to the model |
| `@` | search a file and insert its path |

## Writing the prompt

The prompt works like a small vim. It starts in **INSERT** (the mode is shown at the bottom right), and `Esc` goes to
**NORMAL**, where letters are commands. If typing does strange things, press `i`.

| Keys (NORMAL) | Action |
|---|---|
| `i` `a` `I` `A` | Insert before / after cursor, at line start / end |
| `o` / `O` | Open a new line below / above (and insert) |
| `h` `j` `k` `l`, `w` `b` `e`, `0` `^` `$`, `gg` `G`, `f`/`t`, `%`, `{` `}` | Motions (counts work: `3w`, `25G`) |
| `x`, `dd`, `dw`, `D`, `cc`, `cw`, `C`, `ciw`, `ci"`, `di(`, `yy`, `yiw`, `p` `P`, `J`, `r` | Edit with operators and text objects |
| `v` / `V` | Visual / visual-line selection, then `d` `c` `y` |
| `u` / `Ctrl+R` | Undo / redo (one change at a time, like vim) |
| `.` | Repeat the last change |
| `k` on the first line / `j` on the last | Previous / next prompt from history |
| `:` | Ex line: `:tree`, `:model opus`, `:!git status` (runs a shell command, your draft is kept), `:q` |
| `ZZ` / `ZQ` | Quit pi (only if the prompt is empty) / quit anyway |

Two keys belong to pi instead of vim: `Enter` sends the prompt in both modes, and **`Esc` in NORMAL stops the running
agent** (so from INSERT it is `Esc` `Esc`). Yanked text also goes to the system clipboard.

Keys in every mode:

| Keys | Action |
|---|---|
| `Ctrl+H` `Ctrl+J` `Ctrl+K` `Ctrl+L` | move the cursor left / down / up / right; up and down also in menus |
| `Shift+Enter` (kitty), `\` then `Enter` (everywhere) | new line; also `o` / `O` in NORMAL and `Alt+O` in INSERT |
| `Ctrl+G` | write the prompt in nvim; save and quit to come back |
| `Alt+Up` | take queued messages back into the editor |
| `Alt+K` / `Ctrl+W` / `Alt+Delete` | delete to the end of the line / the word before / the word after |
| `Ctrl+C` / `Ctrl+D` | clear the prompt (twice: quit) / quit when it is empty |

They are set in `pi/keybindings.json`. The full pi-vim reference is `~/.pi/agent/npm/node_modules/pi-vim/README.md`.

## Reading the conversation

pi uses the whole window and scrolls inside itself, so the scrolling of tmux and the terminal does not see the
conversation. These keys work while you type:

| Keys | Action |
|---|---|
| `Alt+U` / `Alt+D`, `PageUp` / `PageDown` | half a page / a page up and down |
| `Alt+Y` / `Alt+E`, mouse wheel | line by line (`Alt` + wheel is faster) |
| `Alt+P` / `Alt+N` | previous / next of **your prompts** |
| `Alt+<` / `Alt+>` | top / back to the end, following new output |
| `Alt+/` | search: `Enter` next, `Shift+Enter` previous, `Esc` closes |
| `Ctrl+O` / `Ctrl+T` | show or hide full tool output / thinking |
| `Ctrl+X` or `/copy` | copy the last answer (selecting with the mouse copies too) |
| `/export` | save the session as an HTML page |

Search finds only what is shown, so press `Ctrl+O` first to search in long outputs. If you prefer the terminal's own
scrollback, choose `tuiMode: regular` in `/settings`; then tmux copy mode works.

pi draws Mermaid diagrams as text and formulas (`$x^2$`) as Unicode maths.

The footer shows the speed after every reply, e.g. `27 tok/s · first token 1.2s · qwen4-35b-a3b avg 27`: how fast the
model writes, how long you waited for the first token, and the average of this session. Very short replies are not
measured. `/tps` lists all models; `PI_TPS=0` turns it off.

### What a request cost

Every request ends with its cost. Only you see it, it is not sent to the model:

```text
Cost of this request $0.541 · 3m12s
who                        model                        turns  tools    cost  share
worker                     anthropic/claude-sonnet-5-6     31     40  $0.275    51%
main                       anthropic/claude-sonnet-5-6     12     15  $0.142    26%
cache warming              anthropic/claude-sonnet-5-6      -      -  $0.091    17%
scout ×2                   anthropic/claude-sonnet-5-6      8     11  $0.033     6%
all subagents                                                         $0.308    57%

every subagent call (3)
worker#1: fix the parser   anthropic/claude-sonnet-5-6     31     40  $0.275    51%
  └ scout#1: find callers  anthropic/claude-sonnet-5-6      7      9  $0.027     5%
    └ scout#1: deeper      anthropic/claude-sonnet-5-6      1      2  $0.006     1%

this request                                                          $0.541
earlier requests (/cost)                                              $0.511
session = footer                                                       $1.05
output $0.340 · cache read $0.190 · input $0.011
```

- **who:** `main` is your conversation, then one line per subagent role and model (`×2` = two tasks). Subagents of
  subagents have their own line. A wide window also shows the tokens.
- **turns / tools:** how often the model answered, and how many tool calls it made.
- **every subagent call:** one line per call, and below it the calls it made itself. Only the first 25 are shown;
  `Ctrl+O` shows all.
- **session = footer:** the `$` in the footer counts the whole session. The last lines show how much of it is this request
  and how much came before; `/cost` splits the whole session.
- **cache warming:** pi refreshes the provider's prompt cache while a request runs and up to 30 minutes after it, so that
  your next message is cheap and quick. In big conversations this adds up. What it spends while you are away is in
  the next report. `"cacheWarming": "streaming"` in `pi/settings.json` stops it between requests, `"off"` everywhere.
- **compaction:** the summary pi writes when the conversation gets too long.
- While subagents run, the footer and `/session` include them a few seconds behind.
- `/cost` shows the same table for the whole session. `PI_COST=0` turns the report after each request off.
- The numbers are list prices times tokens, as pi calculates them; your invoice decides.

## Before pi starts working

pi may not change files, or start subagents that can, before it has four things: the **goal**, the **reason** for it, the
**definition of done** and the **limits**. For the last three it has to quote the words they come from (your request,
your answer, a project file), and the extension looks for that quote; without one it has to ask you. Models otherwise
fill such gaps with something plausible and do not say so. You see the result as a `task_brief` block; press `Esc` `Esc` if it got something
wrong. Plain questions are answered directly, and reviews and searches (subagents that only read) need no brief: a
reviewer asks only if it is not clear what to review.

- Writing all four yourself saves the question: *"Add a `--quiet` flag (our CI logs are unreadable). Done when `--quiet`
  prints only errors and the tests pass. Do not change the JSON output."*
- Subagents do the same and ask the agent that started them, also in `/rpi auto`. Ralph rounds and an unattended
  main session have nobody to ask: they assume the option that is easiest to undo and say so. So does anyone whose
  question stays unanswered.
- The extension checks that the quote exists, not that it was understood rightly. Shell commands are not blocked, because reading
  the project needs them.
- `PI_BRIEF=0 pi` turns the check off.

## What you get at the end

After a task with a [brief](#before-pi-starts-working) that changed files or ran subagents, the screen ends like this, below the [cost report](#what-a-request-cost):

```text
Goals 2/3 · add a --quiet flag
 ✅ only errors are printed with --quiet — cargo test quiet
 ✅ the JSON output is unchanged — snapshot test
 ❌ documented in the README — not done: the README is generated
 ✎ assumed: warnings count as output, not as errors (from the logger's levels)

Changed files (2)
 • src/main.rs +12 −3  new --quiet flag, passed to the logger
 • tests/cli.rs +20 −0  test for the quiet output

Picture
 (a Mermaid diagram, when it explains the change better than words)

Needed from you
 👉 decide whether warnings should be silent too

What went wrong
 • the README was not updated — it is generated by build.rs
```

- **Read from the bottom:** what is needed from you and what went wrong are last, so they are on screen when pi stops.
  The rest is there when you want it (`Alt+U`).
- The goals are the definition of done pi [recorded at the start](#before-pi-starts-working), and the file list comes
  from git, so neither can be quietly shortened. 🟡 = partly done, ❔ = pi ended without filing its report.
- Pictures are drawn in the terminal; a richer one is an HTML page in `thoughts/reports/`, listed with its link.
- Questions and answers without changes end with the cost report only. In print mode (`pi -p`) and inside Zed the
  report is written as the answer.

## Subagents

A subagent is a separate pi process with an empty context, its own role and its own model. It does one job and returns
only its report, so the main conversation stays small. pi starts them by itself when a job is broad; you can also ask:

- *"Use three scouts to find out how login, sessions and tokens work."*
- *"Let a reviewer check the diff."*
- *"Run the scouts on Sonnet."* (a model you name wins over the configured one)

### Follow what they do

| You want | Do |
|---|---|
| progress | the `subagent` block updates live; the widget above the prompt shows running groups and who waits for an answer |
| **read any report** | **`Alt+A`** or `/agents`: newest first, `Enter` opens it. In the pager `j`/`k` line, `Ctrl+D`/`Ctrl+U` half page, `n`/`p` next/previous report, `q` closes |
| the report as a file | in `/rpi`: `thoughts/rpi/<run>/agents/`, else `~/.pi/agent/orchestra/reports/<day>/` |
| every step it took | `pi --session <file>` with the path from the report's **Session** line |
| the cost | the [report after each request](#what-a-request-cost), each subagent's report, `/rpi cost` for a whole run |

### Roles

The model of each role: [pi-models.md](pi-models.md#what-runs-where).

| Role | Job | Changes files? |
|---|---|---|
| `scout` | finds where things are | no |
| `worker` | general implementer | yes |
| `reviewer` | reviews code | no |
| `data-flow-tracer` | follows one piece of data | only its table |
| `mikado-prober` | tries a risky change in a throwaway copy | only that copy |
| `ralph` | one round of a Ralph loop | yes |
| `rpi-researcher`, `rpi-planner` | write the research and the plan | only their document |
| `rpi-implementer` | implements one work package | only its files |
| `rpi-research-reviewer`, `rpi-plan-reviewer`, `rpi-implement-reviewer` | check the research, the plan, each phase | only their review |
| `strategist`, `gatherer`, `ideator`, `screener`, `experimenter`, `experiment-auditor`, `red-team` | [idea discovery](../pi/skills/idea-discovery/README.md) | only their files |

Your own role: `~/.pi/agent/agents/<name>.md`, or `.pi/agents/<name>.md` in a trusted project, in the format of
[`pi/agents/`](../pi/agents). The same name replaces a built-in role.

### Files and questions

- **Files:** when several subagents edit in parallel, each one declares the files it `owns`. Overlaps are refused before
  anything starts, edits elsewhere are blocked, and a git check afterwards lists stray changes. Shell commands run in a
  [sandbox](#the-sandbox).
- **Questions** go up one level at a time until someone can answer, at the end you. The others keep working. Without an
  answer (4 hours in human mode, 20 minutes in auto mode) the subagent takes the option that is easiest to undo and
  lists it under "Assumptions".

```mermaid
sequenceDiagram
    participant U as You
    participant M as Main agent
    participant R as rpi-researcher
    participant S as scout
    M->>R: subagent (task)
    R->>S: subagent (task)
    S->>R: ask_parent "which codename?"
    Note over R: R's subagent call returns early with the question
    R->>M: ask_parent (R cannot answer)
    Note over M: M's subagent call returns early with the question
    M->>U: ask_parent (human mode only, auto mode decides)
    U-->>M: answer
    M-->>R: subagent_continue (answer)
    R-->>S: subagent_continue (answer)
    S-->>R: final report
    R-->>M: final report
```

### The sandbox

The shell commands of subagents run in a sandbox (bubblewrap, installed by `install.sh`), so a careless command cannot
damage your project or home folder. Your own session (`main`) is not sandboxed.

| Subagent | Can change with shell commands | Everything else in the project |
|---|---|---|
| has `owns` | its own files | a private copy: builds and tests work, the changes are dropped when it ends |
| only reads (`scout`, `reviewer`) | nothing | the same private copy |
| edits without `owns` (one `worker`, `ralph`) | the whole project, including git | - |

- `/tmp` and tool caches (`~/.cache`, `~/.cargo`, `~/.npm`, ...) are always writable. The rest of the disk is read-only.
- The subagent is told when a change was undone or a path is read-only, so it can report it instead of guessing.
- **Network** only for `gatherer`, `experimenter`, `experiment-auditor`, `worker` and `ralph`. An implementer that needs a
  new dependency has to ask: download it yourself, or add the role to `sandbox.network` in `orchestra.json`.
- **Experimenters** of a discovery have no network and see an empty holdout folder until they
  [release it](rpi.md#discovery).
- **First build:** a subagent that owns only some files does not keep its build output, so a project without an existing
  build folder is built from scratch by each of them. Build once before a big run.
- It protects against accidents, not attacks: subagents can still read your files.
- Something does not work in it? Add the folder to `sandbox.writable`, or turn it off with `"enabled": false` or
  `PI_SANDBOX=0 pi`. `/orchestra show` tells whether it is active. Without bubblewrap subagents run as before.

## Skills

A skill is a set of instructions for one kind of work. pi loads one when your request matches its description; you
can also start it with `/skill:<name> <request>`. Each folder in [`pi/skills/`](../pi/skills) has a `README.md` for you
(what it does and why, with a diagram) and a short `SKILL.md` for the model. [Zed](zed.md) uses the same skills.
How they fit together - `/rpi` runs the whole chain, every skill also works on its own:

```mermaid
flowchart TD
    T(["task"]) --> BL["baseline: size, build + test today"]
    T -.->|"answer unknown: find a strategy / approach"| ID["idea-discovery: frame, many ideas, locked tests, experiments, audit, red team, go / no-go"]
    ID -.->|"go: build it"| R
    BL -.->|"big repo"| RM["repo-map: the most-used definitions, ranked"]
    RM -.-> R
    BL --> R["rpi-research: how the code works today, ideas"]
    R -.->|"risky move / cut / API change"| MP["mikado-probe: try it in a throwaway copy, map what breaks"]
    R -.->|"how does data move?"| DF["data-flow-analysis: trace + diagrams"]
    MP & DF -.-> R
    R --> P["rpi-plan: phases, parallel work packages, tests"]
    P -.->|"untested behavior touched"| CT["characterization-tests: pin today's behavior first (phase 0)"]
    CT -.-> P
    P -.->|"before approving"| AN["rpi-analyze: requirements traced to phases and tests, no contradictions"]
    AN -.-> P
    P --> I["rpi-implement: phase by phase, reviewed"]
    I -.->|"many independent edits"| PO["parallel-orchestration: split into orthogonal waves"]
    I -.->|"same edit at many call sites"| LSC["large-scale-change: codemod, expand, shards, contract"]
    I -.->|"C++ concurrency or hot path"| CV["cpp-verify: sanitizers, benchmark compare"]
    I --> D(["done"])
    D -.->|"lessons learned"| PC["project-context: short, verified AGENTS.md block for the project"]
    RL["ralph-loop: same prompt in a loop, unattended, for a backlog"]
```

| Skill | Ask for it when | You get |
|---|---|---|
| **Understand** | | |
| `rpi-research` | "how does X work?", before planning | `thoughts/research/<date>-<slug>.md` |
| `data-flow-analysis` | "where does this value come from?" | a report with diagrams in `thoughts/dataflow/` |
| `repo-map` | you are new in a big repository | a ranked list of the most-used definitions |
| **Plan** | | |
| `rpi-plan` | a change needs more than one step | `thoughts/plans/<date>-<slug>.md` |
| `rpi-analyze` | "does this plan cover the ticket?" | a table requirement → phase → test, and findings |
| `mikado-probe` | "what breaks if I remove or move this?" | a graph of what must be done first |
| `idea-discovery` | the idea itself must be found by experiment | go / no-go with evidence |
| **Change** | | |
| `rpi-implement` | a plan is approved | code and an updated plan |
| `rpi-flow` | (started by `/rpi`) | [a whole run](rpi.md) |
| `parallel-orchestration` | a big job has independent parts | integrated changes |
| `large-scale-change` | the same edit in many files | a script and one commit per group of files |
| `ralph-loop` | a long list of small items | a commit per item |
| **Check** | | |
| `debug` | "it fails and I do not know why" | the proven cause, a fix, a regression test |
| `review-diff` | "review my changes" before a commit or merge | confirmed findings only; you choose what to fix |
| `characterization-tests` | you change code without tests | tests that record today's behavior |
| `cpp-verify` | C++ threads, memory or hot paths change | sanitizer and benchmark verdicts against the old version |
| **Keep** | | |
| `handoff` | the session is long, you switch models, or stop for the day | `thoughts/handoffs/<date>-<slug>.md` to continue from |
| `project-context` | a project has no or an old `AGENTS.md` | a short, checked block (shown as a diff) |
| `cleanup-audit` | skills, rules or docs have piled up | a table of what to remove or merge; you choose |

Results go to `thoughts/` in the project. Commit it as documentation, or add it to `.gitignore`.

### Data-flow reports

Diagrams in a report render in pi and in nvim (kitty). To check them or see them in a browser:

```bash
S=~/Shop/config/pi/skills/data-flow-analysis/scripts
node $S/check-mermaid.mjs report.md --show   # check, and draw as text
node $S/mermaid-html.mjs report.md --open    # zoomable page in the browser
```

## Terminals: kitty vs. the Fedora terminal (Ptyxis)

Everything works in kitty. The Fedora terminal sends the same code for some different keys:

- **`Shift+Enter` = `Enter`:** this cannot be fixed. Use `\` then `Enter`, or `Alt+O`.
- **`Ctrl+H` = Backspace, `Ctrl+J` = new line:** the `terminal-keys` extension fixes both. The price: `Ctrl+Backspace`
  moves left instead of deleting a word; use `Ctrl+W`. `PI_LEGACY_CTRL_KEYS=0` turns the fix off.

## Keeping pi fast

Measured on this machine: pi starts in 0.5 s (the extensions are 0.14 s of it) and a key press takes 2 ms, also in a
130 MB session. What makes it slow is a **long conversation**, because the model reads all of it again at every step
(about 640 short steps from the sessions on this machine, all models mixed):

| Conversation | Average cost per step | Slowest 10% of steps |
|---|---|---|
| 100k-300k tokens | $0.04-0.06 | over 4 s |
| 400k-600k | $0.18 | over 5-11 s |
| 600k-900k | $0.18-0.27 | over 7-9 s |

- **Automatic limit:** Claude 5.6 conversations are compacted at 400k tokens (pi's default is nearly 1M). The model
  then works from a summary and rereads files when it needs them. To change it: set `reserveTokens` to 1,000,000 minus the limit in each entry
  under `compaction.modelOverrides` in `pi/settings.json`.
- **You:** `/new` for a new topic (`/handoff` first to carry the work over), `/compact` after a big step, subagents for broad searches.
- **Images** the model reads stay in the conversation and make it slow to open and send. Let a subagent look at them.
- **Slow commands:** when a command takes more than 15 seconds, the `slow-commands` extension reminds Opus 5.6 to run
  independent parts at the same time. You do not see the reminder. `PI_SLOW_REMINDER=0` turns it off.
- `Shift+Tab` to `medium` or `low` thinking gives the quickest answers.

## Troubleshooting

| Problem | Fix |
|---|---|
| A changed skill, role, key or extension has no effect | `/reload` |
| Letters do not appear while typing | you are in NORMAL mode: `i` |
| `Shift+Enter` sends the prompt | see [Terminals](#terminals-kitty-vs-the-fedora-terminal-ptyxis). In kitty + tmux restart the tmux server once (`tmux kill-server`, closes all sessions) |
| `Ctrl+H` deletes, `Ctrl+J` breaks the line | the terminal-keys extension is not loaded: `/reload`, then check `pi list` |
| Subagents fail with a connection error | the Qwen server is unreachable ([pi-models.md](pi-models.md#qwen4-remote-server)) |
| "model … is not available" | no login or key for it: `/login`, `pi/scripts/set-api-key.sh <provider>`, or choose another model with `/orchestra` |
| A 400 error after switching to Claude 5.6 | see [Claude 5.6](pi-models.md#claude-56) |
| A provider's monthly budget is used up | move its roles with `/orchestra`, and park the old values under `"$paused"` in `orchestra.json` |
| An `/rpi` run stopped | `/rpi status`, then `/rpi resume` |
| A subagent reports "Read-only file system" or no network | [the sandbox](#the-sandbox): `sandbox.writable` / `sandbox.network` in `orchestra.json` |
| Subagents seem stuck | one waits for an answer: tell pi to continue the batch, or to cancel it |
| pi feels slow | see [Keeping pi fast](#keeping-pi-fast) |
| The disk fills up | delete `~/.pi/agent/orchestra/sessions/*` and old runs in `thoughts/` |
| What is loaded? | `pi list`, `/hotkeys`, `pi --verbose` |

## Files and maintenance

| In the repo | Installed as | What |
|---|---|---|
| `pi/settings.json` | `~/.pi/agent/settings.json` | default model and thinking level, packages, compaction |
| `pi/orchestra.json` | `~/.pi/agent/orchestra.json` | model per role, limits ([reference](pi-models.md#orchestrajson-reference)) |
| `pi/models.json` | `~/.pi/agent/models.json` | extra providers: `anthropic-api`, `qwen-local`, `deepinfra` |
| `pi/keybindings.json` | `~/.pi/agent/keybindings.json` | keys |
| `pi/` | loaded in place from `~/Shop/config/pi` | extensions (orchestra with the cost report, context-window, slow-commands, terminal-keys, tps), skills, roles |

These are links, so what pi saves (`/settings`, `/orchestra`) changes the repo: `git diff` shows it. Logins, sessions
and npm packages in `~/.pi/agent/` stay on the machine. If the repo is not in `~/Shop/config`, change `packages` in
`pi/settings.json`.

After changing anything in `pi/`, run both checks. They call no model and need no network:

| Command | Checks |
|---|---|
| `node pi/scripts/check-sync.mjs` | the `/rpi` flow is described the same everywhere; every skill and role is short, valid and documented; every diagram renders. `--fix` copies the flow diagram into rpi.md |
| `pi/tests/run.sh` | every `*.test.mts` (the extension's rules) and `*.test.sh` (the helper scripts, `zed/`) in `pi/tests/` |

How to write skills and prompts: [`AGENTS.md`](../AGENTS.md#writing-for-the-models).
