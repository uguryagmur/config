# pi (pi.dev)

Config: [`pi/`](../pi). Installed by [`install.sh --links`](../install.sh) (part of `./install.sh`):

| Repo | Installed as | What |
|---|---|---|
| `pi/settings.json` | `~/.pi/agent/settings.json` (symlink) | new sessions: `anthropic/claude-sonnet-5-5` (subscription), thinking `high`; `packages`: this repo's `pi/` + `npm:pi-vim`; `compaction.modelOverrides`: smaller compaction reserves for the local Qwen model (see [Local model](#local-model-qwen4-llamacpp)) |
| `pi/models.json` | `~/.pi/agent/models.json` (symlink) | extra providers: `anthropic-api` (Anthropic billed to an API key, for `/rpi`), `qwen-local` (the local llama.cpp server) and `deepinfra` (see below) |
| `pi/` (a pi package) | listed in settings as `~/Shop/config/pi`, loaded in place (not copied) | the **orchestra**, **terminal-keys** and **tps** extensions + the skills in `skills/` |
| `pi/keybindings.json` | `~/.pi/agent/keybindings.json` (symlink) | Ctrl+h/j/k/l movement and friends |
| `pi/orchestra.json` | `~/.pi/agent/orchestra.json` (symlink) | model + thinking level per agent role |
| (npm) `pi-vim` | installed by pi into `~/.pi/agent/npm/` | vim modes in the prompt editor |
| `pi/agents/*.md` | used by the extension | subagent roles and their prompts |

After editing anything here: `/reload` inside pi. Everything else in `~/.pi/agent/` is machine-local and not in the repo: `auth.json` (logins), `sessions/`, `npm/`, `models-store.json`.

The links work both ways. When pi saves a setting (`/settings`, picking a default model, the changelog version after an update) or `/orchestra` saves a model choice, the repo file changes too. `git diff` shows it; commit it or `git checkout` it.

The package path `~/Shop/config/pi` assumes the repo lives at `~/Shop/config`. Elsewhere, edit `packages` in `pi/settings.json` (`install.sh` warns about it).

### Anthropic: subscription for chats, API key for `/rpi`

Two Anthropic credentials side by side, as two providers:

| Provider | Credential | Used by |
|---|---|---|
| `anthropic` (built in) | your subscription: `/login` → Anthropic (OAuth) | every new session and normal prompts (`settings.json`: Sonnet 5.5, thinking high), and subagents you start outside `/rpi` |
| `anthropic-api` (`pi/models.json`) | an API key in `~/.pi/agent/auth.json` | the `/rpi` orchestrator and every Anthropic role inside a run (`pi/orchestra.json`) |
| `deepseek`, `google` | their API keys (as before) | only when a role or you pick one of their models (no role does by default) |

- **Add the key:** `~/Shop/config/pi/scripts/set-api-key.sh anthropic-api` (hidden input; checked with a free request to Anthropic; saved with mode 600 next to your OAuth login). `/login` does not list custom providers, hence the script. Remove it: `set-api-key.sh --remove anthropic-api`.
- **Starting `/rpi`** switches the session to `anthropic-api/claude-sonnet-5-5` (medium); when the run ends (done, stopped at a gate, `/rpi abort`, `/rpi detach`) it **switches back** to the model and thinking level you had, so later prompts go to the subscription again.
- **Roles inside a run use the provider written in `orchestra.json`.** `anthropic-api/...` is billed to the API key, `anthropic/...` to the subscription (OAuth). Shipped: the orchestrator is on the API key; the researcher and the three reviewers are on the subscription (`anthropic/claude-sonnet-5-5`); everything else is the local Qwen model.
- **Subagents outside a run** (you ask for a subagent in a normal chat): `providerOutsideRpi` in `orchestra.json` maps `anthropic-api` to `anthropic`, so they use the subscription too.
- **Before the key exists**, `anthropic-api` models count as unavailable: `/rpi` warns and keeps the current model, and Anthropic roles start on their `fallbacks` (the batch result says so). Add the key before a real run.
- `anthropic-api`'s models are copies of pi's catalog entries (prices, limits, thinking levels); after a pi update that changes them, refresh `pi/models.json` from `pi-ai`'s `providers/data/anthropic.json`.

### Local model: Qwen4 (llama.cpp)

Most subagents run on a model on this PC: `qwen-local/qwen4-35b-a3b`, served by llama.cpp at `http://127.0.0.1:8080/v1` (provider `qwen-local` in `pi/models.json`; cost 0, no API key). The server's scripts are in this repo ([`qwen/`](../qwen), commands `qwen4-serve`, `qwen4-lan`, `qwen4-models`); the weights and TLS keys live outside it in `~/Shop/qwen/`. Everything about it (first-run download of llama and the weights, quantizations, settings, sharing on the home Wi-Fi) is in [qwen.md](qwen.md).

- **Start it first:** `qwen4-serve` (Ctrl-C stops it; on a new machine the first run downloads llama and about 32 GB of weights). If it is not running, local roles fail with a connection error. Then `fallbacks` do **not** reliably switch (they react to missing credentials and provider errors such as 401/429/5xx, not to a refused connection): start the server, or ask in the chat for another model (see Models and thinking).
- **Limits that shape the flow:** 2 parallel requests (`SLOTS`, the script's default), 49 152 tokens of context per request (`contextWindow` in `models.json`), max 8 192 output tokens, no reasoning (`thinking: off` in `orchestra.json`). With `maxConcurrency: 4` more than two local subagents at once simply queue in the server. Briefs, skills and stage cards are kept short for this reason; a role that needs a large context (a researcher reading a big codebase) is on Sonnet.
- **Compaction:** `pi/settings.json` has `compaction.modelOverrides` for this model (`reserveTokens` 14 746, `keepRecentTokens` 8 000), so pi compacts the session before the small window overflows. `contextCompactPercent` / `contextCompactTokens` in `orchestra.json` are only for the `/rpi` orchestrator (Sonnet).
- **Ralph:** a Ralph loop uses the model you selected with `/model`, so `/model` → `qwen-local/qwen4-35b-a3b`, then start it ([Ralph loop](#5-ralph-loop)).
- **Use it elsewhere:** `/model` → search "qwen", or `pi --model qwen-local/qwen4-35b-a3b`; in `orchestra.json` a role takes the same name.

### DeepInfra

DeepInfra is not built into pi; `pi/models.json` adds it as the provider `deepinfra` (OpenAI-compatible, `https://api.deepinfra.com/v1/openai`).

- **Add the key:** `~/Shop/config/pi/scripts/set-api-key.sh deepinfra` (hidden input; checked with a free request to DeepInfra's `/v1/me`; saved in `~/.pi/agent/auth.json`). Until then the `deepinfra` models do not show up in `/model`.
- **Use a model:** `/model` → search "deepinfra", or `pi --model deepinfra/deepseek-ai/DeepSeek-V4.1-Flash`. In `orchestra.json` a role takes the same name, e.g. `"scout": {"model": "deepinfra/deepseek-ai/DeepSeek-V4.1-Flash"}`.
- **Configured models** (prices per million tokens in/out, from DeepInfra's list):

| Model | In / out | Context | Thinking |
|---|---|---|---|
| `deepseek-ai/DeepSeek-V4.1-Flash` | $0.20 / $0.60 | 1M | always on |
| `deepseek-ai/DeepSeek-V4-Pro` | $1.30 / $2.60 | 1M | always on |
| `moonshotai/Kimi-K3.1-Pro` | $2.00 / $10.00 | 1M | always on |
| `zai-org/GLM-5.3` | $0.90 / $4.00 | 1M | always on |
| `Qwen/Qwen3.8-Max` | $1.65 / $4.95 | 256K | off/low/medium/high |
| `MiniMaxAI/MiniMax-M3` | $0.28 / $1.10 | 512K | always on |
| `openai/gpt-oss-120b` | $0.04 / $0.17 | 128K | off/low/medium/high |

- **More models, or prices changed:** `node ~/Shop/config/pi/scripts/deepinfra-models.mjs list [filter]` shows what DeepInfra serves (`*` = configured); `add <id>...`, `remove <id>...`, and `refresh` (prices/context; your hand edits to `compat` and thinking are kept). Then `/reload`.
- **Thinking:** models DeepInfra tags `reasoning_effort` get pi's off/low/medium/high (`"none"` = off). The other reasoning models think on every request, so pi offers only `high` for them. DeepSeek, Kimi, GLM and MiniMax send their earlier reasoning back with tool calls, as their own APIs need.
- **Not checked live yet:** the thinking settings follow DeepInfra's model tags and pi's catalog for the same models on other hosts. Routing and the key were tested (pi lists the models and sends the key to DeepInfra). If a model rejects a request (an error about `reasoning_effort` or `reasoning_content`), edit its `compat` in `pi/models.json`.

> **Cost:** with Anthropic subscription auth, pi (a third-party harness) is billed per token. Every subagent is a full model session, and parallel research, reviews and overnight flows multiply that. That is why the bulk roles (scouting, implementing, planning, discovery) run on the free local Qwen model, and Sonnet is used where a mistake is expensive and the context is large: the `/rpi` orchestrator, the main researcher and the reviewers. The live choice per role is in `pi/orchestra.json`; `/orchestra` shows it and changes it; a model you name in the chat wins (below).

---

## 1. Editing prompts like in nvim

### pi-vim (modes)

The prompt starts in **INSERT** (label bottom-right of the editor). `Esc` → **NORMAL**.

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

Two keys behave like pi, not like vim:
- **`Esc` in NORMAL aborts the running agent** (pi's interrupt). From INSERT that means `Esc Esc`.
- **`Enter` in NORMAL submits** the prompt.

Yanks and deletes also go to the system clipboard. Full reference: `~/.pi/agent/npm/node_modules/pi-vim/README.md`.

### Custom keys (`pi/keybindings.json`)

| Keys | Action | pi default it replaces |
|---|---|---|
| `Ctrl+H` `Ctrl+J` `Ctrl+K` `Ctrl+L` | Move cursor left / down / up / right (INSERT too); up/down also in menus and lists | `Ctrl+J` newline, `Ctrl+K` delete to end, `Ctrl+L` model picker |
| `Shift+Enter` | New line (kitty; not in the Fedora terminal, see below) | (was also `Ctrl+J`) |
| `\` then `Enter` | New line (works in every terminal) | built in |
| `Alt+K` | Delete to end of line | `Ctrl+K` |
| `Alt+M` | Model picker | `Ctrl+L` |
| `Alt+U` `Alt+D`, `Alt+Y` `Alt+E` | Scroll the conversation half a page / a line | `Alt+D` delete word forward (now `Alt+Delete`), `Alt+Y` yank-pop (dropped) |
| `Alt+P` `Alt+N`, `Alt+<` `Alt+>`, `Alt+/` | Previous / next prompt, top / end, search (see below) | added next to `Ctrl+Shift+Up/Down`, `Ctrl+Home/End`, `Ctrl+Shift+F`, which kitty and Ptyxis keep for themselves |
| `Alt+A` | Subagent reports (`/agents`) | - |

New line, all options: `Shift+Enter` (kitty), `\`+`Enter`, `o`/`O` in NORMAL, `Alt+O` in INSERT (pi-vim).

### Terminals: kitty vs. the Fedora terminal (Ptyxis)

See also [docs/kitty.md](kitty.md) for the kitty setup and [Images in nvim](kitty.md#images-and-mermaid-in-nvim).

A terminal turns key presses into bytes. Old-style terminals send ASCII control codes, and several keys share one code:

| Key | kitty (kitty keyboard protocol) | Ptyxis / GNOME Terminal (VTE, legacy codes) |
|---|---|---|
| `Ctrl+H` | its own code `ESC[104;5u` | `0x08` = the code for Backspace |
| `Ctrl+J` | its own code `ESC[106;5u` | `0x0A` = line feed, the code for "new line" |
| `Shift+Enter` | its own code `ESC[13;2u` (kitty.conf forces this even for tmux) | `0x0D` = exactly the same as `Enter` |
| `Backspace` / `Enter` | own codes | `0x7F` / `0x0D` |

So in Ptyxis, pi sees Ctrl+H as Backspace and Ctrl+J as "new line". NORMAL mode is not affected: there pi-vim reads every key itself. INSERT mode uses pi's own key handling.

`pi/extensions/terminal-keys.ts` fixes Ctrl+H and Ctrl+J. In those terminals Backspace sends `0x7F` and Enter sends `0x0D`, so a lone `0x08` or `0x0A` can only be Ctrl+H or Ctrl+J. The extension rewrites them into the kitty codes before pi reads them. It does nothing in kitty, and pasted text is not affected. Side effect: Ctrl+Backspace, which VTE also sends as `0x08`, now moves left too; delete a word with `Ctrl+W` or `Alt+Backspace` instead. Disable it with `PI_LEGACY_CTRL_KEYS=0`.

**Shift+Enter cannot be fixed in Ptyxis**: it sends exactly the same byte as Enter, and tmux can't tell them apart either. Use `\`+`Enter`, `Alt+O` or `o`, or use kitty (everything works there, also through tmux).

Math in messages: pi renders `$x^2$` and `$$...$$` as Unicode maths
(`∫₀¹ x² dx = 1/3`, `α β`, `ℝⁿ`); display blocks get the 2-D layout, and a formula
wider than the window falls back to its LaTeX source. nvim uses the same renderer
([nvim.md](nvim.md#formulas-latex)).

### Other pi keys worth knowing

| Keys | Action |
|---|---|
| `Enter` / `Alt+Enter` | Send / queue a follow-up while pi is working |
| `Esc` | Stop the agent (from INSERT: `Esc Esc`) |
| `Ctrl+G` | Edit the prompt in **nvim** (`$VISUAL` from the bashrc) |
| `Shift+Tab` | Cycle thinking level |
| `Ctrl+P` / `Alt+M` | Cycle models / pick a model |
| `Ctrl+O` | Expand / collapse tool output (subagent reports!) |
| `Ctrl+T` | Expand / collapse thinking |
| `Ctrl+C` / `Ctrl+D` | Clear the editor (twice: quit) / quit when empty |
| `/hotkeys` | All active keys |

### Moving around the conversation (scrolling, search, jumps)

pi runs **fullscreen** (pi's default `tuiMode`): the editor stays at the bottom and the
conversation (the *transcript*) scrolls inside pi. The terminal's and tmux's own scrollback
do not see it, so use these keys (they work while you type, in INSERT and NORMAL):

| Keys | Action |
|---|---|
| `PageUp` / `PageDown` | One page up / down |
| `Alt+U` / `Alt+D` | Half a page up / down (vim's `Ctrl+U` / `Ctrl+D`) |
| `Alt+Y` / `Alt+E` | One line up / down (vim's `Ctrl+Y` / `Ctrl+E`) |
| `Alt+P` / `Alt+N` | Jump to the previous / next of **your prompts** |
| `Alt+<` / `Alt+>` (or `Ctrl+Home` / `Ctrl+End`) | Top of the conversation / back to the end, following new output |
| `Alt+/` | **Search** the conversation: type, `Enter` = next match, `Shift+Enter` = previous, `Esc` closes |
| mouse wheel (`Alt`+wheel = 5× faster) | Scroll |
| `Ctrl+O` | Expand / collapse **all** tool outputs (long command output, subagent reports) |
| `Ctrl+T` | Expand / collapse thinking blocks |
| `Ctrl+X` or `/copy` | Copy the last answer to the clipboard (selecting text with the mouse copies it too) |
| `/tree` | The whole session as a tree: jump to any message, `Ctrl+O` cycles filters (e.g. hide tool results), `Shift+L` labels a message |
| `/export` | The session as an HTML page (read it in a browser) |

When you scroll up, a hint `↓ Jump to latest message` appears; `Alt+>` goes back. Search
finds only what is shown: collapsed outputs (`... 81 more lines`) are searched after `Ctrl+O`.
pi's own defaults for search (`Ctrl+Shift+F`) and prompt jumps (`Ctrl+Shift+Up/Down`) are
taken by kitty and Ptyxis, hence the `Alt` keys. Prefer the terminal's scrollback? `/settings`
→ `tuiMode: regular`; then tmux copy mode (`Ctrl+/` `[`, vi keys, `/` to search) works.

Watch out in pi-vim: **after `Esc` you are in NORMAL mode**, where letters are commands.
Press `i` before typing a prompt or a `/command` (the mode is shown bottom-right).

### Watching and reading subagents

| What | How |
|---|---|
| Progress while they run | The `subagent` block in the conversation updates live: one line per task with status, current tool call, cost. The widget above the editor lists running batches and who waits for an answer |
| A finished batch | The tool result shows every report (shortened); `Ctrl+O` expands it to the full, rendered reports |
| **Any report, any time** | **`/agents`** or **`Alt+A`**: newest reports first (✓ done, ✗ failed, ⊘ aborted, age, model, cost). `Enter` opens a pager: `j`/`k` line, `Ctrl+D`/`Ctrl+U` half page, `Space`/`b` page, `g`/`G` top/end, `r` jumps to the report, `n`/`p` next/previous report, `q` closes. `/agents last` opens the newest one directly |
| A report as a file | Inside `/rpi`: `thoughts/rpi/<run>/agents/`; otherwise `~/.pi/agent/orchestra/reports/<day>/`. Each file has status, model, cost, time, the task brief and the report: open it in nvim in another tmux pane |
| Exactly what a subagent did | Its session (every tool call and result): `pi --session <file>` with the path from the report's **Session** line (`~/.pi/agent/orchestra/sessions/`) |
| A subagent asks a question | The batch returns early with the question; in human mode you answer when pi asks you |
| What a run cost, per role | `/rpi cost` (also in `rpi_status` and `costs.md` at the end) |
| How fast each subagent's model was | tok/s on each task line of the batch result, in the report header (**Speed**) and in the `/agents` list |

### Speed: tokens per second

The **tps** extension (`pi/extensions/tps.ts`) adds the generation speed to the footer after
every reply:

```text
27 tok/s · first token 1.2s · qwen4-35b-a3b avg 27
```

- **tok/s**: output tokens divided by the time from the first streamed token to the end of
  the reply, so waiting in the provider's queue and reading the prompt are not mixed in.
  Output tokens include thinking, so a model that thinks a lot is measured on everything it
  generates.
- **first token**: time from the request to the first streamed token (TTFT), which grows
  with the prompt size and the provider's load.
- **avg**: token-weighted average of the current model in this session.
- `/tps`: average speed and first-token time of every model used in this session.
- Very short replies (under 16 tokens or 0.1 s) are skipped: tokens arrive in network bursts,
  so their timing says nothing.
- Subagents are measured the same way; see the line above. `PI_TPS=0` turns the footer item off.

---

## 2. Subagents - the orchestra extension

pi has no built-in subagents; `pi/extensions/orchestra` adds them. Each subagent is a separate `pi` process with a fresh context and its own model and thinking level. It returns only its final report, which keeps the parent's context small.

### Tools the model gets

| Tool | What it does |
|---|---|
| `subagent` | Run one or more tasks (several = parallel). Returns all reports when every task is done, or **early** when a subagent asks a question. |
| `subagent_continue` | Answer pending questions (by id, e.g. `b2.q1`) and keep waiting; also re-attach to or cancel a batch. |
| `ask_parent` | Ask the agent one level up. At the top level it asks **you** (human mode) or tells the agent to decide and record it (auto mode). |
| `rpi_*` | The RPI flow rails (only active while a flow runs; see below): `rpi_status` (stage, budgets, the stage card), `rpi_transition` (the only way to move; refuses what the diagram or the size forbids), `rpi_gate` (the human review dialog, or the auto-mode self-review), `rpi_config` (size, budgets, phases, locked preregistrations), `rpi_record` (decisions into `decisions.md`), `rpi_compact` (intentional compaction with handoff notes). |
| `ralph_loop` | Run a Ralph loop (see below). |

### Roles (`pi/agents/*.md`)

| Role | Purpose | Edits files? |
|---|---|---|
| `scout` | fast read-only recon, returns a compact map | no |
| `mikado-prober` | tries a change in a throwaway worktree, maps what breaks | only its worktree |
| `worker` | general implementer | yes |
| `reviewer` | read-only code review | no |
| `data-flow-tracer` | traces one data path, hop table | its hop-table file |
| `ralph` | one Ralph iteration (may delegate); runs on the session model | yes |
| `rpi-researcher` | researches ONE idea, writes a research doc (may delegate to scouts) | its doc |
| `rpi-research-reviewer` | verifies research, compares ideas | its review |
| `rpi-planner` | phased plan with parallel work packages (may delegate) | plan.md |
| `rpi-plan-reviewer` | checks plan correctness and orthogonality | its review |
| `rpi-implementer` | implements one work package | owned files |
| `rpi-implement-reviewer` | runs a phase's checks, reviews its diff | its review |
| `strategist` | idea discovery: frame, depth round of ideas, go/no-go decision; reads + writes only, never searches | its file |
| `gatherer` | idea discovery: sourced facts, data sources, prior art (and why it failed); may `curl` public APIs | its dossier file |
| `ideator-deepseek` / `ideator-gemini` | idea discovery: 5-10 idea cards from one lens (two families for diversity) | its cards file |
| `screener` | idea discovery: scores cards on the frame's rubric; writes preregistrations | its file |
| `experimenter` | idea discovery: runs one preregistered test (holdout once), writes results with a verdict | its experiment folder + results |
| `experiment-auditor` | idea discovery: re-runs a passing experiment, hunts look-ahead, leakage, bugs | its audit |
| `red-team` | idea discovery: attacks a finalist (why the edge exists, costs, limits, capacity) | its report |
| any other role (your own) | | |

Model tiers (shipped `pi/orchestra.json`): **Sonnet 5.5 through your subscription** (`anthropic/claude-sonnet-5-5`, thinking high) for `rpi-researcher`, `reviewer`, `rpi-research-reviewer`, `rpi-plan-reviewer` and `rpi-implement-reviewer`; the **orchestrator** on Sonnet with the API key (`anthropic-api/...`, medium); **every other role on the local Qwen4 model** (`qwen-local/qwen4-35b-a3b`, thinking off, also the `defaults` for roles without an entry). In the implement phase the implementer (local Qwen) and its reviewer (Sonnet) are different model families, which is the point: a model tends to favor its own output. Role names such as `ideator-deepseek` are historical: the model is whatever `orchestra.json` says. `/orchestra` shows and changes the live choice and only offers the thinking levels of the model you picked (the local model has none).

Idea discovery is designed for cost: the strongest models (Fable, Opus) should only think on short dossiers and never run tool loops, a second family (Gemini) is meant for ideas and audits, and a cheap model reads, fetches, screens and runs experiments; the orchestrator is in the loop the whole run, so it is the biggest token bucket, and the hard decisions are separate strategist calls. Today all of those roles are on the local Qwen model (`/orchestra show` lists the live models); to use the designed tiers again, set `strategist`, `red-team`, `ideator-gemini` and `experiment-auditor` in `orchestra.json` or name the models in the chat.

**Model fallbacks.** `fallbacks` in `orchestra.json` maps a model to the one to use instead (followed as a chain, at most 3 steps). A role whose model has no credentials starts on its fallback (the batch report says so). A subagent whose provider fails before it did any work (credits depleted, quota, auth, overload: HTTP 401/402/403/429/5xx) is restarted once per step on the next model in the chain; the report notes the switch. Shipped chain: Gemini → Sonnet (API key); Fable → Opus → Sonnet (API key) → local Qwen; local Qwen → Sonnet (subscription). A failed task is listed at the top of the batch result and in the run's `log.md`, so an overnight run does not continue silently without it.

Add or override a role: create `~/.pi/agent/agents/<name>.md` (same format; same name replaces the built-in), or `.pi/agents/<name>.md` in a trusted project.

### Questions climb the tree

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

Other subagents keep working while one waits. If no answer comes (20 min in auto mode, 4 h in human mode), the subagent takes the most conservative option and lists it under "Assumptions".

### Parallel work: file ownership

- Every file-editing task in a parallel call must declare `owns` (paths/globs it may modify), and the lists must be disjoint. The tool **refuses** overlapping lists before starting anything.
- Inside the subagent, `edit`/`write` outside its owned paths are **blocked**.
- After the batch, a git check lists changed files that no task owned (e.g. changed through bash, or build artifacts that are not gitignored).
- `owns` is relative to the task's own `cwd` (absolute paths work too), so tasks in other folders or repos are checked correctly.
- The check also covers batches that are **still running** (e.g. one paused on a question): a new task may not own what a running one owns. The git check after a batch counts files owned by any batch that ran at the same time as owned.
- Shell commands are not sandboxed: a write through `bash` outside `owns` is only caught by the git check, and not at all in gitignored directories (such as `thoughts/`). Role prompts tell agents to keep shell writes inside their paths.
- Read-only roles (`scout`, `reviewer`) parallelize freely; give them `owns: []`. `data-flow-tracer` writes one file - its hop table - so give it that path in `owns`.

### Models and thinking

Precedence: **what you ask for in the chat** > your role entry in `orchestra.json` > the agent file > your `defaults` > inherited from the parent.

- `orchestra.json` is the default. Say in the chat "use Opus for the reviewers" or "run the scouts on the local qwen model": the orchestrator passes `model` / `thinking` on those `subagent` calls and it wins over the file. Inside `/rpi` it also records your instruction (`rpi_record`) so it survives compaction. Without such a request the parameters stay empty and the file decides.
- **Ralph is the exception**: every iteration runs on the **current session model and thinking level** (`/model`), whatever `orchestra.json` says for `ralph` or `defaults`; only a model you name in the chat overrides it. Made for small local models: pick the model, start the loop.

- `/orchestra` - menu: pick any role, then a model and a thinking level (saved to `~/.pi/agent/orchestra.json`, which is this repo's file).
- `/orchestra show` - current table.
- `/orchestra project` - per-project overrides in `.pi/orchestra.json` (trusted projects).
- `orchestrator` = the main session's model/thinking while an `/rpi` flow runs.

A model that is not available falls back to the parent's model (noted in the result).

### Where things go

- Subagent session files: `~/.pi/agent/orchestra/sessions/<day or run>/` - open one with `pi --session <file>` to see exactly what a subagent did. Delete old ones whenever you like.
- Reports of every subagent: `<run>/agents/` in an RPI flow, else `~/.pi/agent/orchestra/reports/<day>/` - browse them with `/agents` (`Alt+A`).
- `Ctrl+O` on a subagent result shows every report rendered as markdown.
- Costs per task in an RPI flow: `<run>/costs.jsonl` (one line per finished task: role, model, status, cost, tokens).

---

## 3. Skills

Skills load when the task matches; force one with `/skill:<name> <request>`. The same skills also serve the Zed editor ([zed.md](zed.md)): `install.sh` links them into `~/.agents/skills/`. Each skill folder has two documents: `SKILL.md` (short, what the agent reads, limits enforced by check-sync) and `README.md` (for you: what it does, why, a diagram; never loaded by the agent).

| Skill | Use it for | Output |
|---|---|---|
| `rpi-research` | understand how code works today (+ assess candidate approaches) with parallel scouts/researchers | `thoughts/research/<date>-<slug>.md` |
| `rpi-plan` | phased plan, orthogonal work packages with file ownership, success criteria; interactive. Phases follow a named change pattern ([change-patterns.md](../pi/skills/rpi-plan/references/change-patterns.md), each with a diagram) | `thoughts/plans/<date>-<slug>.md` |
| `rpi-analyze` | cross-check task, constraints, research, decision and plan: traceability matrix (requirement → phase → verification) and findings by severity; read-only ([how](../pi/skills/rpi-analyze/SKILL.md)) | the plan's Traceability table + findings |
| `rpi-implement` | execute a plan phase by phase with parallel implementers, verify, review, record progress | code + updated plan |
| `rpi-flow` | the whole flow, orchestrated - start it with `/rpi` (not by itself) | `thoughts/rpi/<run>/` |
| `parallel-orchestration` | split any big task into orthogonal waves with disjoint ownership, then dispatch and integrate | - |
| `data-flow-analysis` | trace how data moves (functions, alternative paths, shape changes) with Mermaid diagrams | `thoughts/dataflow/<date>-<subject>.md` (+ HTML) |
| `ralph-loop` | set up and run a Ralph loop | `thoughts/ralph/<run>/` |
| `characterization-tests` | pin what untested code does today (snapshot / golden / approval tests that pass on the unchanged code) before changing it; in `/rpi` it becomes phase 0 ([how](../pi/skills/characterization-tests/SKILL.md)) | tests; `golden.sh` cases in `tests/golden/` |
| `large-scale-change` | one mechanical edit across many files: codemod, expand, disjoint shards (built/tested/committed separately, in parallel), contract ([how](../pi/skills/large-scale-change/SKILL.md)) | codemod script, a commit per shard |
| `project-context` | create / refresh / audit a short verified block in a project's AGENTS.md (commands run and timed, layout, conventions with sources, pitfalls); `/rpi` proposes one at the end ([how](../pi/skills/project-context/SKILL.md)) | AGENTS.md block (shown as a diff, never committed by the agent) |
| `repo-map` | ranked map of the most-used definitions per file (Aider-style, regex-based, no dependencies); the starting point for scouts in big repos ([how](../pi/skills/repo-map/SKILL.md)) | stdout, or `research/repo-map.md` in `/rpi` |
| `idea-discovery` | greenfield / cutting-edge: find and validate the idea first - frame (metric, test protocol, kill criteria), cheap breadth across model families, Fable depth, screening, locked preregistrations (`prereg.sh`), experiments, cross-family audit, red team, go/no-go; cost-aware model routing ([how](../pi/skills/idea-discovery/SKILL.md)); in `/rpi`: size `discovery` | `thoughts/discovery/<date>-<slug>/` or `<run>/discovery/` |
| `mikado-probe` | before a risky move/cut/API change: try it in a throwaway git worktree, let the build reveal the prerequisites, recurse, report the graph; compiled projects build out of tree ([how](../pi/skills/mikado-probe/SKILL.md)) | `research/03-probe-<idea>.md` or `thoughts/research/<date>-probe-<slug>.md` |
| `cpp-verify` | C++ changes on concurrent or hot-path code: sanitizer matrix in out-of-tree builds (`sanitize.sh`), only NEW findings count (`new-findings.sh`), repeated TSan runs, `rr`, benchmark baseline and significance test (`bench-compare.sh`) ([how](../pi/skills/cpp-verify/SKILL.md)) | a verdict table; logs in the build dir |
| `learn-mode` | optional layer for human mode (`learn: on` in task.md): you guess before reading the research, explain the riskiest phase before approving, answer 3 questions after each phase, write the hot-path WPs yourself; `learned.md` ([how](../pi/skills/learn-mode/SKILL.md)) | `learned.md` |
| `harness-eval` | measure your own setup: run the same small task in two variants (skills before/after, compaction 45 % vs 60 %), compare cost, time, review loops (`harness-eval.mjs`) ([how](../pi/skills/harness-eval/SKILL.md)) | `thoughts/harness-eval/<date>-<slug>.md` |

`thoughts/` is the `artifactsDir` in `orchestra.json`. Commit it if you want the research and plans as team documentation; otherwise add it to the project's `.gitignore`.

---

## 4. RPI flow (`/rpi`)

Research → plan → implement, after [ACE-FCA](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/ace-fca.md): the main session is the **orchestrator**, subagents do the heavy reading and writing, everything durable lives in files, and review effort goes where it has the most leverage (research and plan).

### Commands

| Command | Does |
|---|---|
| `/rpi <task>` | Start a flow; asks for the mode |
| `/rpi human <task>` / `/rpi auto <task>` | Start in that mode |
| `/rpi status` | Stage, phase, budgets, cost so far, next steps |
| `/rpi cost` | Cost table of the run: each role and the orchestrator, with models, tasks (failed ones), cost and share of the total |
| `/rpi mode auto` / `/rpi mode human` | Switch mode mid-flow (e.g. going to bed) |
| `/rpi resume [id]` | Continue an unfinished flow (after a restart, crash, or `/new`); reports stale research and points at `handoff.md` |
| `/rpi list` | Runs in this project |
| `/rpi abort` / `/rpi detach` | Stop the flow / stop showing it (stays resumable) |

A widget above the editor shows the stages, the current one and its review budget.

### The flow

```mermaid
flowchart TD
    A(["/rpi task"]) --> BL["baseline: size, build + test today, repo map, constraints + compatibility boundaries"]
    BL -->|"size discovery: frame (metric, test protocol, kill criteria)"| DS["discover: dossier, cheap ideas from many lenses, Fable depth, screen"]
    DS --> EX{"experiment: locked preregistrations, parallel tests, audit, red team / gate: discovery"}
    EX -->|"no-go, rounds left: graveyard"| DS
    EX -->|"no-go"| P(done)
    EX -->|"go: build the chosen idea"| B
    BL --> B[research]
    B --> AR["area researchers: facts per area (large codebases)"]
    AR --> IM["impact map: every reference, public API, dependency depth"]
    IM --> MP["Mikado probe per risky idea: try it in a throwaway worktree, map what breaks"]
    MP --> C["researcher: idea 1"] & D["researcher: idea 2"] & E["researcher: idea m"]
    C & D & E --> F{research review}
    F -->|"update needed (gap, unproven 'safe to move')"| B
    F -->|"pick best idea, with reasoning"| G{idea check}
    G -->|idea update needed| F
    G -.->|"new direction (gate)"| B
    G -->|"gate: research (human reads impact map + decision)"| ST1["stale-research check"]
    ST1 --> H["plan: outline first (human mode), change pattern, phase 0 pins untested behavior"]
    H --> I{"plan review: every caller handled, every requirement traced?"}
    I -->|update needed| H
    I -.->|"research proved wrong"| B
    I -->|"gate: plan (phases leaves-first)"| ST2["stale-research check"]
    ST2 --> J[implement phase k]
    J --> K[implementer WP 1] & L[implementer WP 2] & M[implementer WP n]
    K & L & M --> N{"implement review: only NEW test failures count"}
    N -->|changes| J
    N -->|pass, more phases| J
    N -->|pass, last phase| O{"final review: full suite + public API diff / gate: final"}
    N -.->|"replan: plan proved wrong"| H
    O -->|feedback| B & H & J
    O --> LS["lessons: agents-md-proposal.md for the project's AGENTS.md (human decides)"]
    LS --> P(done)
```

The `rpi_*` tools only allow these edges. Each transition hands the orchestrator the instructions for the next stage (`pi/skills/rpi-flow/references/stages.md`). This diagram is a copy of the one in `pi/skills/rpi-flow/SKILL.md`; `node pi/scripts/check-sync.mjs` checks that they, the stage cards and the state machine agree.

### Modes

| | human | auto (overnight) |
|---|---|---|
| After discovery (discovery tasks) / research / plan / at the end | a review dialog: approve, revise with feedback, send back, switch to auto, stop | passes automatically after the orchestrator's self-review checklist |
| Questions nobody below can answer | asked to you | the orchestrator decides and records it in `decisions.md` |
| The model stops early | it waits for you | it is nudged to continue (up to 3 times) |

Loops you ask for at a gate do not count against budgets.

### Task size and review budgets

In the baseline stage the orchestrator sizes the task with `rpi_config set_size` (with a reason). The size sets the starting budgets (max review loops per gate) and decides what research must produce. The tools refuse to skip a required artifact:

| Size | Required before moving on | Budgets: extra discovery rounds / research review / idea check / plan review / implement review (per phase) / final |
|---|---|---|
| small | nothing (baseline optional) | 0 / 1 / 0 / 1 / 1 / 1 |
| medium | `research/01-baseline.md` (impact map recommended) | 0 / 2 / 1 / 2 / 2 / 1 |
| large | `research/01-baseline.md`, `research/02-impact.md` | 0 / 3 / 1 / 3 / 3 / 2 |
| brownfield | `research/01-baseline.md`, `research/02-impact.md` | 0 / 4 / 2 / 4 / 3 / 2 |
| discovery | `discovery/frame.md`; dossier, ideas, shortlist; locked preregistrations, audits, red team, `decision.md` (see below) | 1 / 2 / 1 / 2 / 2 / 1 |

It can re-size or raise single budgets later, with a reason, never above `budgetCeiling` (6) and never below what is used. A refused loop forces a decision instead of an endless cycle.

### Discovery (task size `discovery`)

For tasks where the idea itself is the unknown ("find a betting strategy that beats the
closing line", "find a faster algorithm for..."). The flow runs the
[idea-discovery](../pi/skills/idea-discovery/SKILL.md) steps as two stages before the normal
research → plan → implement, which then builds the chosen idea:

| Stage | What happens | Who |
|---|---|---|
| baseline | `discovery/frame.md`: metric and baseline, test protocol (holdout, costs, sample size, variant budget), kill criteria, rubric, lenses | strategist |
| discover | dossier (sourced facts, data, prior art) → idea cards from 3-5 lenses → depth round → two screeners → shortlist | gatherers, ideators, strategist, screeners |
| experiment | preregistrations locked (`rpi_config preregister`) → experiments in parallel → audits of every pass → red team of ≤ 3 finalists → `discovery/decision.md` → gate `discovery` | screeners, experimenters, experiment auditor, red team, strategist |
| then | **go** → research / plan / implement build the chosen idea; **no-go** with budget → another round from `discovery/graveyard.md`; **no-go** → done | |

Rails: the frame needs `## Test protocol` and `## Kill criteria`; `discover` needs dossier, ideas and shortlist; leaving `experiment` needs every `results-<id>.md` to have a locked, **unchanged** preregistration (sha256 in state.json and `discovery/prereg.lock`) and a `Verdict:` line, every pass an `Audit:` line, and for go a chosen idea with a pass, a clean audit and a red team that is not `fatal`. Another round (`experiment` back to `discover`) needs `discovery/graveyard.md`: the killed ideas and why. Start one with `/rpi auto <task>` and say in the task that it is a discovery task (the orchestrator sizes it in the baseline stage).

### Intentional compaction

ACE-FCA keeps the context window at 40-60%. When the orchestrator's context passes `contextCompactPercent` (default 60%) **or** `contextCompactTokens` (default 150k tokens; with 1M-token models 60% would be 600k tokens re-read and paid for on every turn):

1. at the end of that turn it is told so (once) and finishes the current step;
2. it writes its working state with `rpi_compact` → `handoff.md` (stage, subagent batches and question ids in flight, what it learned that is not on disk yet, next steps) and ends its turn;
3. the session is compacted with instructions specific to the run, then continues by itself from `rpi_status` + `handoff.md`.

If it ignores the request and the window reaches threshold + 15% (or 1.25 × the token limit), the session is compacted anyway. Set both to 0 to turn this off.

### Stale research

Research describes the code at one commit. The check runs on `rpi_status`, on `/rpi resume`, when entering `plan`, and when implementation starts after the plan review (not on every entry into `implement`): it lists commits since then that are **not** the run's own phase commits, and which of their files the research, decision or plan cite. Those claims are re-checked before anyone relies on them.

### Run directory (`thoughts/rpi/<run-id>/`)

| File | Contents |
|---|---|
| `task.md` | the task |
| `research/01-baseline.md` | code map, build/test commands and durations, current test result |
| `discovery/` | discovery runs: `frame.md`, `dossier-<n>-<topic>.md` → `dossier.md`, `ideas/<role>-<lens>.md` → `ideas.md`, `screen-a.md` / `screen-b.md` → `shortlist.md`, `prereg-<id>.md` + `prereg.lock`, `experiments/<id>/`, `results-`, `audit-`, `redteam-<id>.md`, `graveyard.md`, and `discovery/decision.md` (go / no-go) |
| `research/repo-map.md` | ranked definitions of a large repository (scouts start from it) |
| `research/02-impact.md` | every reference of the touched symbols, public API, dependency depth |
| `research/03-probe-<idea>.md` | Mikado probe: prerequisite graph, leaves to start with, surprises |
| `research/00-questions.md`, `area-<n>-*.md`, `idea-<n>-*.md` | research questions, facts per area, one doc per idea |
| `decision.md` | chosen idea and why it beats the others (the discovery run's own go / no-go decision is `discovery/decision.md`) |
| `plan.md`, `progress.md` | the plan (phases, work packages, criteria), what was done |
| `reviews/` | every review (research, idea check, plan, each phase, final) |
| `summary.md` | the final summary |
| `decisions.md` | every decision, assumption, risk and your gate feedback |
| `log.md` | timeline of transitions, budgets, gates, compactions |
| `handoff.md` | the orchestrator's notes at the last intentional compaction |
| `agents/` | every subagent's report: status, model, cost, the brief, the report (`/agents` to browse) |
| `costs.jsonl` / `costs.md` | cost per subagent task (written as tasks finish) / the table per role at the end (`/rpi cost` any time) |
| `agents-md-proposal.md` | lessons of the run for the project's AGENTS.md (verified commands, constraints, pitfalls); you decide whether to apply it |
| `agents/` | full reports of all subagents |
| `state.json` | the flow state (resume uses it) |

Code changes: branch `rpi/<run-id>` (if nothing outside `thoughts/` was uncommitted), one commit per phase, never pushed.

### Overnight recipe

```bash
dev ~/Projects/app        # tmux workspace: nvim + pi
# in pi:  /orchestra      # check the models (cost!)
# in pi:  /rpi auto <detailed task, incl. how to verify>
# Ctrl+/ then d           # detach; pi keeps running in tmux
```

In the morning: `dev ~/Projects/app`, then read `summary.md` and `decisions.md`, `git log --oneline rpi/<run-id>`, `git diff main...rpi/<run-id>`. Bad direction? Send feedback with `/rpi resume` and `/rpi mode human`, or throw the branch away.

### Brownfield: large codebases and libraries

ACE-FCA's own failure case (removing hadoop from parquet-java) was research that "didn't go deep enough through the dependency tree". So, depending on the task size (enforced by the tools, see above), the flow requires before any idea is chosen:

| Artifact | Contents | Used by |
|---|---|---|
| `research/01-baseline.md` | code map; exact build/test/lint commands and durations; targeted test commands per area; **which tests already fail** | implementers (fast checks), every review (only NEW failures count) |
| `research/area-<n>-*.md` | facts per area, gathered once (large codebases), so idea researchers do not re-derive and contradict them | idea researchers |
| `research/02-impact.md` | every reference of every touched symbol, public API involved, **transitive dependencies followed to the leaves** (`cargo tree`, `mvn dependency:tree`, ...) | research review (re-runs searches), plan review (every reference handled), implement review |
| `research/03-probe-<idea>.md` | Mikado probe of risky ideas: the change tried in a throwaway worktree, what broke, recursively | research review, planner (phases leaves-first) |
| prior art | the most similar past change (`git log -S`) | researchers, planner |

And the rules that follow from it:
- a claim like "X can be moved safely" is a gap unless backed by a reference search and the dependency graph;
- the plan has an **Impact and compatibility** section, every caller from the impact map is handled, public APIs stay compatible (add, migrate, deprecate, remove) unless the task says otherwise;
- the plan names its change pattern (expand / migrate / contract, branch by abstraction, strangler fig, feature flag, characterization first, leaves first, sharded LSC) and its phases follow it;
- phases are reviewable in one sitting; mechanical bulk edits use a codemod in expand / sharded migrate / contract phases (`large-scale-change`), not dozens of hand edits;
- the baseline records the project's **constraints** with evidence and the task's **compatibility boundaries**; plan review traces every requirement, boundary and constraint to a phase and a check (`rpi-analyze`);
- touched behavior without tests is pinned first (phase 0, characterization tests passing on the unchanged code);
- bug fixes start with a failing test; the final review diffs the public API (`cargo semver-checks`, japicmp, API Extractor, `abidiff`, ...);
- stale research is detected automatically (see above) and re-checked before planning and implementing.

**Use human mode for the research and plan gates**, then `/rpi mode auto` for implementation. The ACE-FCA authors say it plainly: what makes it work on hard problems is a person who knows the codebase reviewing research and plans.

### Improvements over the original diagram

- **Research questions + candidate ideas** written before researching; facts kept apart from opinions, and every claim cited `path:line`.
- **Replan edge** (implement review → plan) when implementation proves the plan wrong; otherwise that was only reachable after all phases passed.
- **Orthogonality is enforced**, not just requested: disjoint `owns`, blocked edits, a git check after every parallel batch. Compiled projects: one worktree and one out-of-tree build dir per parallel work package (`wp-worktree.sh`).
- **Test integrity**: implementers must not skip, loosen or special-case tests and report `Tests changed` / `Special cases`; `test-integrity.sh` flags skipped/disabled tests and removed assertions for the reviewer.
- **Fact researchers never see the ticket**, only the questions; in human mode the planner writes a 2-page **outline** (vertical slices, test checkpoints) for you before the full plan.
- **Drift check** at the final review (complexity and size of the changed files against the start commit).
- **Budgets with a ceiling**; human-requested loops are free.
- **Durable state** (`state.json`, artifacts) so flows survive compaction, crashes and restarts (`/rpi resume`), plus a state summary injected into every prompt.
- **Auditability for auto mode**: `decisions.md`, `log.md`, full subagent reports and session files, per-phase commits on a branch.
- **Mode switch mid-flow** and a "switch to auto" option at every gate.
- **Baseline stage, task sizes, impact map, stale-research check, intentional compaction** for large existing codebases (sections above).

---

## 5. Ralph loop

Same prompt, fresh context, one item per iteration, until done ([details](../pi/skills/ralph-loop/SKILL.md)). Ask pi: *"set up a ralph loop for …"* (or `/skill:ralph-loop`). It writes `specs/`, `AGENT.md`, `PROMPT_plan.md`, `PROMPT.md` and generates `IMPLEMENTATION_PLAN.md` with you.

| Run it | How |
|---|---|
| inside pi | the agent calls `ralph_loop` (progress shows live; Esc stops); every iteration uses the current session model and thinking level (`/model`) |
| in tmux, overnight | `~/Shop/config/pi/skills/ralph-loop/scripts/ralph.sh -n 40` from the project root (`--model`, `--thinking`; `--protect 'tests/**'` stops with exit 3 when an iteration changes protected files) |
| stop after the current iteration | `touch thoughts/ralph/STOP` |

Logs: `thoughts/ralph/<run>/iter-NNN.md`, `log.md`. Ralph commits every iteration, so run it on a branch. It stages with `git add -u` plus named new files (never `-A`), and writes what it learns to `LEARNINGS.md` (you review it) instead of editing its own `AGENT.md`. The default prompt is for greenfield code; on brownfield code use `/rpi`.

Small context (local model): keep `PROMPT.md` and `AGENT.md` to a few hundred tokens, one small single-file item per iteration, specs split per topic.

---

## 6. Data-flow analysis

Ask *"how does X flow from A to B?"* or `/skill:data-flow-analysis <subject>`. The report has a hop table (function, `path:line`, shape in → out, how it is passed, transformation, conditions), alternative paths, and diagrams: data-flow flowchart, call-stack sequence diagram, shape-evolution class diagram (+ lifecycle / ER when useful). pi draws Mermaid right in the terminal.

```bash
S=~/Shop/config/pi/skills/data-flow-analysis/scripts
node $S/check-mermaid.mjs report.md --show   # validate (same renderer as pi) + lint for mermaid.js pitfalls
node $S/mermaid-html.mjs report.md --open    # zoomable dark HTML page in the browser
```

---

## 7. `orchestra.json` reference

| Key | Default | Meaning |
|---|---|---|
| `orchestrator` | `{model: anthropic-api/claude-sonnet-5-5, thinking: medium}` | model/thinking of the main session during `/rpi` (falls back to the current model if unavailable); the previous model is restored when the run ends |
| `providerOutsideRpi` | `{}` (shipped: `{"anthropic-api": "anthropic"}`) | provider swaps for subagents started outside an `/rpi` run |
| `defaults` | `{}` (shipped: the local Qwen model, thinking off) | fallback for roles without an entry |
| `roles.<name>` | see `pi/orchestra.json` or `/orchestra show` | `{model: "provider/id", thinking: "off…max"}` per role |
| `defaultMode` | `human` | mode preselected by `/rpi <task>` |
| `maxConcurrency` | 4 | subagents running at once (per pi process); the local Qwen server serves 2 at a time, the rest queue |
| `maxParallelTasks` | 8 | tasks per `subagent` call |
| `maxDepth` | 2 | main → subagent → sub-subagent |
| `questionTimeoutMinutes` | `{auto: 20, human: 240}` | how long a subagent waits for an answer |
| `taskTimeoutMinutes` | 90 | kill a subagent after this much working time (0 = never); time spent waiting for an answer to its question does not count |
| `fallbacks` | `{}` (shipped file: see above) | `"provider/model": "provider/model"` - fallback when a model is unavailable or its provider fails before any work |
| `artifactsDir` | `thoughts` | where research/plans/runs go (per project) |
| `persistSubagentSessions` | true | keep subagent session files |
| `budgets` / `budgetCeiling` | discovery 1, research_review 2, idea_check 1, plan_review 2, implement_review 2, final_review 2 / 6 | starting loop budgets (until the task is sized) / hard max |
| `autoNudges` | 3 | nudges for a stalled auto flow |
| `contextCompactPercent` | 60 | orchestrator context % that triggers intentional compaction (0 = off) |
| `contextCompactTokens` | 150000 | the same as an absolute size; whichever comes first (0 = off). Keeps 1M-token orchestrators cheap |
| `ralph` | 25 iterations, `<promise>COMPLETE</promise>`, 3 failures | Ralph defaults |

---

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| Changed a skill, agent, keybinding or the extension | `/reload` |
| A provider's budget is used up for a while (e.g. Gemini's monthly cap) | move its roles to other models and park the old choices under `"$paused"` in `orchestra.json` (ignored by the extension; currently: `ideator-gemini` and `experiment-auditor` on the local Qwen model until Gemini resets). Copy them back to `roles` to restore. Unplanned outages are covered by `fallbacks` |
| Local subagents fail at once with a connection error | the Qwen server is not running: `qwen4-serve` (see [Local model](#local-model-qwen4-llamacpp)) |
| A subagent "model not available" | the role's model has no credentials: `/orchestra` → pick another, or `/login` |
| `Shift+Enter` sends the prompt | Ptyxis/GNOME Terminal can't send it (see [Terminals](#terminals-kitty-vs-the-fedora-terminal-ptyxis)): use `\`+`Enter` or kitty. In kitty + tmux: restart the tmux server once (`tmux kill-server`) |
| `Ctrl+H` deletes / `Ctrl+J` sends or breaks the line | the terminal-keys extension is not loaded: `/reload`, check `pi list` |
| Flow stopped in auto mode | `/rpi status`, then `/rpi resume` |
| A batch seems stuck | a subagent is waiting for an answer: the model must call `subagent_continue`; or ask pi to cancel the batch |
| Disk use | delete `~/.pi/agent/orchestra/sessions/*` and old `thoughts/` runs |
| Check what is loaded | `pi list`, `/hotkeys`, startup listing (`pi --verbose`) |

---

## 9. Maintaining the package (checks and tests)

Run both after changing anything in `pi/`; neither calls a model or needs the network.

| Command | What it checks |
|---|---|
| `node pi/scripts/check-sync.mjs` | the `/rpi` flow agrees everywhere (`rpi.ts`, stage cards, the flow diagram and budget table in `rpi-flow/SKILL.md` and this file); every skill has a short `SKILL.md` (size limit, `Use when ...` description, linked references), a `README.md` with a diagram and a row here and in the root README; every role has a prompt; every Mermaid diagram renders. `--fix` copies the flow diagram into this file |
| `pi/tests/run.sh` | the extension's rails with a mock `ExtensionAPI` (`rpi.test.mts`: transitions, gates, budgets, model resolution including "the chat wins" and Ralph's session model; `tps.test.mts`) and one bash test per helper script |

| Bash test | Script it covers |
|---|---|
| `scripts.test.sh` | `golden.sh` (a case recorded elsewhere must fail in a changed checkout), `verify-context.sh`, `repo-map.mjs` (JSON through a pipe, C++ headers, excludes), `shards.mjs --exact` |
| `test-integrity.test.sh` | `rpi-implement/scripts/test-integrity.sh` (skipped, disabled, removed tests) |
| `probe-worktree.test.sh` | `mikado-probe/scripts/probe-worktree.sh` (worktree, out-of-tree build dir) |
| `wp-worktree.test.sh` | `parallel-orchestration/scripts/wp-worktree.sh` (a worktree per work package, ordered merge, conflicts) |
| `ralph-sh.test.sh` | `ralph-loop/scripts/ralph.sh` with a stub `pi` (marker, limit, STOP, `--protect`) |
| `cpp-verify.test.sh` | `cpp-verify/scripts/*` (the sanitizer builds are skipped when `cmake` is missing) |
| `harness-eval.test.sh` | `harness-eval/scripts/harness-eval.mjs` |
| `zed.test.sh` | `zed/` (not a skill): settings and keymap parse, keymap actions exist in the installed Zed, skills valid for Zed and linked, `install-zed.sh` |
| `qwen.test.sh` | `qwen/` (not a skill): the model downloader against a fake Hugging Face, the first-run download in `qwen4-serve.sh`, `install-llama.sh` |

Rules for changing skills (what goes into `SKILL.md`, what into `README.md`) are in [`AGENTS.md`](../AGENTS.md).
