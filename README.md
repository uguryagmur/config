# config

My Linux (Fedora) setup for coding in the terminal: **bash + tmux + Neovim + [pi](https://pi.dev)**.

| File | Installed as | Docs |
|---|---|---|
| [`bashrc`](bashrc) | `~/.bashrc` | [docs/bash.md](docs/bash.md): prompt, history, keys, aliases, `t` / `dev` |
| [`tmux.conf`](tmux.conf) | `~/.tmux.conf` | [docs/tmux.md](docs/tmux.md): sessions, windows, panes, copy mode, pi in tmux |
| [`nvim/`](nvim) | `~/.config/nvim` | [docs/nvim.md](docs/nvim.md): every keymap, plugins, LSP, maintenance |
| [`kitty/`](kitty) | `~/.config/kitty` | [docs/kitty.md](docs/kitty.md): look of the Fedora terminal, images, Mermaid in nvim |
| [`pi/`](pi) | `~/.pi/agent/{settings,keybindings,orchestra}.json`; the package loads from the repo | [docs/pi.md](docs/pi.md): vim keys, subagents, skills, `/rpi` flow, Ralph |
| [`zed/`](zed) | `~/.config/zed/{settings,keymap}.json`, `AGENTS.md`; the pi skills linked into `~/.agents/skills/` | [docs/zed.md](docs/zed.md): Zed with the same skills, roles as profiles, the local Qwen model, and pi inside Zed |
| [`qwen/`](qwen) | commands `qwen4-serve`, `qwen4-lan`, `qwen4-models` in `~/.local/bin` | [docs/qwen.md](docs/qwen.md): the local Qwen model on llama.cpp: automatic weights download, quantizations, LAN sharing |
| [`install.sh`](install.sh) | | **Everything** on a fresh Fedora (packages, Rust, pi, font, llama, the links); `--links` = only the links (symlinks, with backups) |
| [`bootstrap.sh`](bootstrap.sh) | | The engine behind `install.sh` (also works before the repo is cloned) |

bash, tmux and nvim share the same **kanagawa-dragon** colors; kitty ships two themes:
the Ptyxis palette (default, looks like the Fedora terminal) and kanagawa-dragon.

`pi/` contains:
- **orchestra** extension: parallel subagents with their own model and thinking level, questions that climb up to you, enforced file ownership for parallel work, the `/rpi` research → plan → implement flow (human-reviewed or fully automated overnight), and Ralph loops;
- **skills**: the playbooks in `pi/skills/` - the `/rpi` steps, idea discovery, and the helpers for research, planning and implementation (table below);
- vim-style prompt editing ([pi-vim](https://github.com/lajarre/pi-vim)) plus Ctrl+h/j/k/l cursor movement (the **terminal-keys** extension makes Ctrl+H/J work in the Fedora terminal too);
- subagent roles with a model and thinking level each, set with `/orchestra` (shipped: the local Qwen model for the bulk work, Sonnet for the researcher and the reviewers; a model you name in the chat wins).

The same skills also work in the **Zed** editor ([docs/zed.md](docs/zed.md)), and pi runs inside Zed too.

## Fresh Fedora (or after a reinstall)

```bash
sudo dnf install -y git                                   # the only thing it cannot install itself
git clone git@github.com:uguryagmur/config.git ~/Shop/config
~/Shop/config/install.sh                                  # asks once per part; -y = no questions
```

`install.sh` installs everything this setup needs (it hands over to [`bootstrap.sh`](bootstrap.sh);
the two take the same options), in this order:

1. checks Fedora and finds `sudo`
2. **packages** (dnf): `neovim` (0.12), `tmux`, `kitty`, **`gcc`/`g++`**, **`clang`** +
   `clang-tools-extra` (clangd, clang-format), **`llvm`** (+ `llvm-devel`, `lld`, `lldb`), `gdb`,
   `rr`, `valgrind`, `cmake`, `ninja-build`, `ccache`, `make`, `perf`, `rustup`, `nodejs`,
   `tree-sitter-cli`, `ripgrep`, `fd-find`, `fzf`, `tree`, `wl-clipboard`, `ImageMagick`,
   `python3`, `git`, `curl`; for the local model: Vulkan drivers and tools, `bubblewrap`,
   `firewalld`, `NetworkManager`
3. **Rust toolchain** via `rustup-init` (`--no-modify-path`: the bashrc already
   sources `~/.cargo/env`), plus `rust-analyzer`, `clippy`, `rustfmt`
4. **pi** from <https://pi.dev> when it is missing
5. **the repo**, cloned to `~/Shop/config` when it is not there yet
6. **the config links** (`install.sh --links`): bash, tmux, nvim, kitty, pi settings, `pi-latex`,
   and the Qwen commands `qwen4-serve`, `qwen4-lan`, `qwen4-models`, `install-llama` (existing
   files go to `~/.config-backup/<date-time>/`)
7. extras: the **Nerd Font** for kitty (JetBrainsMono), **llama** (llama.cpp, prebuilt binary
   from <https://llama.app>), `pylatexenc`; then a verification table

The **Qwen weights are not downloaded by the installer** (about 32 GB): `qwen4-serve` fetches
them on its first run if they are missing (`./install.sh --download-model` does it up front).
Details: [docs/qwen.md](docs/qwen.md).

| Flag | Effect |
|---|---|
| `-y` | no questions (unattended) |
| `-n` | dry run: print the commands, change nothing |
| `--no-packages` | skip dnf + rustup, only re-apply the rest |
| `--no-extras` | skip the font, llama and the other extras |
| `--copy` | copy the configs instead of symlinking |
| `--with-mermaid` | also install mermaid-cli (~1.1 GB; Mermaid pictures in nvim) |
| `--download-model [QUANT]` | also download the Qwen weights now (default `unsloth`) |
| `--repo URL` | clone from another URL |
| `--force` | try on a non-Fedora system |
| `--links` | (only for `install.sh`) just the config links, nothing else |

It is idempotent: a second run only fills in what is missing.

## Only the config links

```bash
./install.sh --links          # symlinks: edit files in the repo, changes apply immediately
./install.sh --links --copy   # or: copy the files instead
```

`./install.sh` also installs pi itself (<https://pi.dev>); with only `--links`, install pi first:
`curl -fsSL https://pi.dev/install.sh | sh`. Keep the repo at `~/Shop/config`: pi loads its package from there.

pi logins (machine-local, never in the repo): `/login` → Anthropic (your subscription, used by
normal chats and the researcher and reviewer roles), and the Anthropic **API key** for the `/rpi` orchestrator
runs with `pi/scripts/set-api-key.sh anthropic-api` ([why two](docs/pi.md#anthropic-subscription-for-chats-api-key-for-rpi)).
Most subagents run on the **local Qwen4 model** (llama.cpp at `127.0.0.1:8080`, started with
`qwen4-serve`, which downloads llama and the weights on its first run; [docs/qwen.md](docs/qwen.md), [Local model](docs/pi.md#local-model-qwen4-llamacpp)). Optional: DeepInfra
(`pi/scripts/set-api-key.sh deepinfra`; models are managed with `pi/scripts/deepinfra-models.mjs`,
[DeepInfra](docs/pi.md#deepinfra)) and DeepSeek / Google with their API keys.

With symlinks the repo **is** the config: edit a file here (or in nvim via `~/.config/nvim`) and
it applies on the next start or reload. Changes the tools save themselves also land here: the
nvim plugin lockfile, pi's default model, `/orchestra` choices. `git status` shows them.

Existing files are moved to `~/.config-backup/<date-time>/` first. Icons need a
[Nerd Font](https://www.nerdfonts.com/): kitty uses *JetBrainsMono Nerd Font Mono*, installed
by `bootstrap.sh` or `kitty/scripts/install-nerd-font.sh` ([docs/kitty.md](docs/kitty.md#nerd-font)). On the first start, nvim installs its plugins, treesitter parsers and language
servers by itself, and pi installs `pi-vim`.

## Daily workflow

```bash
cd ~/Projects/myapp
dev        # tmux session "myapp": nvim on the left, pi on the right
```

- `Ctrl+/` then `h` / `l` moves between nvim and pi. `Ctrl+/` then `z` zooms a pane.
- pi edits files; nvim reloads them when you come back to it.
- Zed instead of nvim + pi: `zed .` (same skills, profiles and the local Qwen model; [docs/zed.md](docs/zed.md)).
- `Ctrl+/` then `d` detaches. Everything keeps running, and `dev` (or `t`) in that
  folder brings it back.

## Cheat sheet

### tmux: prefix = `Ctrl+/` (press, release, then the key)

| Keys | Action | Keys | Action |
|---|---|---|---|
| `\|` or `\` / `-` | Split right / below | `h` `j` `k` `l` | Move between panes |
| `H` `J` `K` `L` | Resize pane (repeat) | `z` | Zoom pane |
| `c` | New window | `1`…`9`, `n` / `p` | Go to window |
| `<` / `>` | Move window left / right | `,` | Rename window |
| `[` | Copy mode (`v` select, `y` copy, `q` quit) | `]` | Paste |
| `s` / `Tab` | Switch session / fuzzy switch | `d` | Detach |
| `x` | Close pane | `r` | Reload config |

The session badge (top left) turns red after the prefix and yellow in copy mode.
→ [all tmux keys](docs/tmux.md)

### Neovim: leader = `Space` (press it and wait to see every key)

| Keys | Action | Keys | Action |
|---|---|---|---|
| `Space f f` | Find file | `Space f g` | Grep in project |
| `Space Space` | Open buffers | `Space f r` | Recent files |
| `Space e` | File tree | `Space f c` | Colorscheme picker |
| `gd` / `grr` | Definition / references | `K` | Hover docs |
| `Space c a` | Code action | `Space c r` | Rename symbol |
| `]d` / `[d` | Next / prev diagnostic | `Space c f` | Format |
| `]h` / `[h` | Next / prev git change | `Space g p` | Preview change |
| `Space g l` / `Space g m` | Review last commit / whole run | `Space g v` / `Space g V` | Diffview open / close |
| `Space g k` / `Space g x` | Keep / reject hunk | `Space g D` | Compare vs `HEAD~1` |
| `gcc` | Comment line | `saiw"` / `sd"` | Add / delete surround |
| `C-h/j/k/l` | Move between splits | `Space w` / `Space q` | Save / quit |

→ [all nvim keys](docs/nvim.md)

### Bash

| Keys / command | Action |
|---|---|
| `Up` / `Down` | History search for what you've typed |
| `Ctrl+R` | Search history |
| `Ctrl+X Ctrl+E` | Edit the command in nvim |
| `Alt+.` | Insert the last argument of the previous command |
| `t [name]` | Attach to / create a tmux session |
| `dev [dir]` | nvim + pi workspace in tmux |
| `mkcd dir` | Make a folder and `cd` into it |
| `ll`, `la`, `..` | Long list, list hidden files, go up |

The prompt shows the folder, git state, venv, a failed exit code, and how long
slow commands took. → [all bash details](docs/bash.md)

### pi

| Keys / command | Action |
|---|---|
| `Esc` / `i` `a` `o` | NORMAL mode / back to INSERT (vim motions, operators, `u`, `.` in NORMAL) |
| `Ctrl+H/J/K/L` | Move the cursor (also in INSERT) |
| `\`+`Enter` (or `Shift+Enter` in kitty) | New line (`Enter` sends) |
| `Esc` `Esc` | Stop the agent |
| `Ctrl+G` | Edit the prompt in nvim |
| `PageUp`/`PageDown`, `Alt+U`/`Alt+D`, `Alt+Y`/`Alt+E` | Scroll the conversation: page, half page, line |
| `Alt+P` / `Alt+N`, `Alt+<` / `Alt+>` | Previous / next of your prompts; top / back to the end |
| `Alt+/` | Search the conversation (`Enter` next, `Shift+Enter` previous, `Esc` close) |
| `Ctrl+O` | Expand / collapse tool output and subagent reports |
| `/agents` or `Alt+A` | Browse every subagent's report in a pager (`j`/`k`, `Ctrl+D`/`U`, `n`/`p`, `q`) |
| `/rpi status`, `/rpi cost` | Where a run is; what it cost per role |
| footer, `/tps` | Generation speed: tok/s of the last reply, time to first token, average per model |
| `/rpi <task>`, `/rpi auto <task>` | Research → plan → implement flow, human-reviewed or overnight |
| `/orchestra` | Model + thinking level per subagent role |
| `/skill:rpi-research` `rpi-plan` `rpi-implement` | Each step on its own |
| `/skill:data-flow-analysis`, `/skill:ralph-loop`, `/skill:parallel-orchestration` | The other skills |

→ [all pi details](docs/pi.md)

### nvim: images and Mermaid (kitty only)

| Keys | Action |
|---|---|
| markdown with `![..](x.png)` or ```` ```mermaid ```` | drawn inline in the buffer |
| `Space m i` | Image under the cursor in a float |
| `Space m I` | Picker with every image in the project |
| `$x^2$`, `$$...$$`, ```` ```math ```` | LaTeX formulas rendered as Unicode maths (also in pi) |

Mermaid needs `npm install -g --prefix ~/.local @mermaid-js/mermaid-cli` once.
→ [kitty, images, terminals](docs/kitty.md)

## pi skills, explained

A **skill** is a playbook in Markdown (`pi/skills/<name>/SKILL.md`; the Zed editor loads the same files, [docs/zed.md](docs/zed.md)) that pi reads when a
task matches its description - or when you type `/skill:<name> <request>`. Each one starts
has a `README.md` next to it (what it does, why, a diagram) so you can read what the agent will do
before it does it; the model itself reads only the short `SKILL.md`. The heavy lifting happens in **subagents**: separate pi processes with a fresh
context (roles in `pi/agents/`, models per role with `/orchestra`).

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
    HE["harness-eval: measure your own skills and settings"]
    LM["learn-mode: you guess, explain and answer at the gates"]
```

| Skill | In plain words | You get |
|---|---|---|
| `rpi-flow` | the orchestrated research → plan → implement pipeline with review loops and gates; start it with `/rpi`. For tasks whose idea is unknown it first runs idea discovery (task size `discovery`: experiments, go / no-go) and then builds the winner | `thoughts/rpi/<run>/` with every document, a branch with one commit per phase |
| `idea-discovery` | when the answer is not known yet (a strategy, an algorithm, a product idea): fix how success is measured and tested first, let cheap models produce many ideas and the strongest one extend them, lock each test's pass/kill rules before running it, test the best ideas, have another model family audit the code and the strongest model attack the survivors, then decide go / no-go. In `/rpi` it is task size `discovery` | `discovery/decision.md` (go: which idea and what to build; no-go: why), experiments with their code |
| `rpi-research` | find out how the relevant code works **today**, with sources (`file:line`), before anyone decides anything | a research document |
| `rpi-plan` | turn research into small, reviewable phases; inside a phase, work that can run in parallel without touching the same files. It picks a named change pattern first ([change patterns](pi/skills/rpi-plan/references/change-patterns.md): expand/migrate/contract, branch by abstraction, strangler fig, feature flag, ...) | a plan document |
| `rpi-analyze` | read every document of a change (task, constraints, research, plan) and check they agree: each requirement has a phase and a test, no phase does unrequested work, no rule is broken; changes nothing | a traceability table and a list of findings by severity |
| `rpi-implement` | carry out a plan phase by phase, verify, review, record progress | code + an updated plan |
| `project-context` | keep a short block in a project's AGENTS.md with what agents cannot see in the code: commands that really work (each one run and timed), generated directories, conventions with their source, mistakes made before | a verified AGENTS.md block; `verify-context.sh` re-checks it |
| `repo-map` | a one-page overview of a big repository: the definitions the rest of the code uses most, with line numbers, so agents know where to look first | a ranked map (`research/repo-map.md` in `/rpi`) |
| `mikado-probe` | before a risky refactor, try it for real in a throwaway checkout and let the compiler show what depends on what; recurse; delete the attempt | a prerequisite graph: where to start safely, and surprises the research missed |
| `characterization-tests` | before changing code that has no tests, record what it does **today** (outputs for many inputs) as tests that pass now; afterwards every difference is either intended or a bug | tests that pin today's behavior; `golden.sh` for anything with a command line |
| `large-scale-change` | the same edit at hundreds of places (rename, API migration): a tool makes the edit, the old and new form coexist, the files are split into small shards that are built, tested and committed one by one (in parallel), then the old form is removed | a codemod script, one commit per shard, nothing half-migrated |
| `data-flow-analysis` | follow one piece of data through the code: every function, branch and shape change | a report with flowchart, call-sequence and data-shape diagrams |
| `parallel-orchestration` | split a big job into waves of independent tasks, each owning different files, and run them side by side | integrated, verified changes |
| `ralph-loop` | run the same prompt again and again with a fresh agent, one backlog item per round, e.g. overnight; every round uses the model you have selected (good for a small local model) | commits per item, a log |
| `cpp-verify` | C++ changes that touch concurrency or a hot path: sanitizers in separate builds (only new findings count), repeated thread-sanitizer runs, benchmarks compared with a significance test | a verdict table: baseline, now, verdict |
| `learn-mode` | an optional layer for human mode so **you** learn while the AI works: guess before reading the research, explain the riskiest phase before approving, answer three questions after each phase, write the hot-path work packages yourself | `learned.md` |
| `harness-eval` | measure your own setup instead of believing it: the same small task in two variants of the skills or settings, compared on cost, time and review loops | a results table |

Details: [docs/pi.md](docs/pi.md#3-skills).
Planned improvements: [IDEAS.md](IDEAS.md).
