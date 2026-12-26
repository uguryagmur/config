# Models, providers and cost

Which model does what in pi, how to change it, and what it costs. Daily use is in [pi.md](pi.md).

## What runs where

| Who | Model | Thinking | Paid by |
|---|---|---|---|
| your normal chats | Claude Sonnet 5.6 | high | subscription login (`anthropic`) |
| the `/rpi` orchestrator | Claude Sonnet 5.6 | high | API key (`anthropic-api`) |
| `rpi-researcher`, `reviewer` and the three `rpi-*-reviewer`s | Claude Sonnet 5.6 | high | subscription login |
| every other subagent (scout, planner, implementer, worker, discovery roles) | Qwen4 35B (remote server) | off | free |
| Ralph loops | in pi: the session's model; `ralph.sh`: your default model unless `-m` | in pi: the session's; `ralph.sh`: the default unless `-t` | by that model |

The idea: the bulk work is free, and Sonnet is used where a mistake is expensive or the context is large.
The implementer (Qwen) and its reviewer (Sonnet) are different model families on purpose, because a model
tends to like its own output.

> **Cost:** with a subscription login, Anthropic still bills pi per token, because pi is a third-party
> tool. Every subagent is a full session. Each request ends with a [cost report](pi.md#what-a-request-cost);
> `/cost` shows the session and `/rpi cost` a whole run.

## Change a model

| For | How |
|---|---|
| this session | `Alt+M` or `/model`; thinking level: `Shift+Tab` or `/thinking` |
| one request | say it: *"use Opus for the reviewers"*, *"run the scouts on Sonnet"*. This wins over the file |
| a role, permanently | `/orchestra` → role → model → thinking level (saved in `pi/orchestra.json`) |
| one project | `/orchestra project` (saved in the project's `.pi/orchestra.json`, trusted projects only) |
| new sessions | `defaultModel` and `defaultThinkingLevel` in `pi/settings.json` |

`/orchestra show` prints the current table. The order of precedence is: what you say in the chat, the role
in `orchestra.json`, the agent file, `defaults`, the parent's model.

## Claude 5.6

| | Sonnet 5.6 | Opus 5.6 |
|---|---|---|
| Price per million tokens (in / out) | $2 / $10 | $4 / $20 |
| Good for | well-scoped coding, reviews, orchestration | long, hard coding and design work |
| Context / output | 1M / 128k | 1M / 128k |

- **`high` is the default here** (your preference) for both models. Anthropic suggests starting at `medium`, which is
  cheaper and faster: `Shift+Tab` lowers it for routine work.
- Sonnet 5.6 is more thorough than 5.5. Anthropic measured about 10% more cost per task at the default levels.
- Thinking cannot be turned off, so `off` is not offered.
- **Data retention:** 5.6 needs an account with 30-day data retention. If requests fail with a 400 error that
  mentions retention, check the setting in the Claude Console, or go back to 5.5.
- **Refusals:** safety checks can stop requests about biology, breaking cryptography and similar topics, now and
  then harmless ones too. pi shows the reason; see [Fallbacks](#fallbacks) for how to go on.
- **Back to 5.5:** `/model` still offers `claude-sonnet-5-5` and `claude-opus-5-5`. To switch everything, replace
  `5-6` with `5-5` in `pi/settings.json` and `pi/orchestra.json`.

Anthropic's guides: [prompting Sonnet 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6) ·
[prompting Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) ·
[effort levels](https://platform.claude.com/docs/en/build-with-claude/effort).

## Anthropic: two logins

| Provider | Credential | Used by |
|---|---|---|
| `anthropic` (built in) | your subscription: `/login` → Anthropic | normal chats, subagents outside `/rpi`, and the roles that name it |
| `anthropic-api` (`pi/models.json`) | an API key in `~/.pi/agent/auth.json` | the `/rpi` orchestrator and roles that name it |

- **Add the key:** `~/Shop/config/pi/scripts/set-api-key.sh anthropic-api` (hidden input, checked with a free
  request). Remove it with `--remove anthropic-api`. `/login` does not list custom providers.
- **`/rpi` switches the session** to the orchestrator model and switches back to your model when the run ends.
- **Outside a run** `providerOutsideRpi` maps `anthropic-api` to `anthropic`, so subagents use the subscription.
- **Without the key** `/rpi` warns and keeps your current model.
- The `anthropic-api` entries in `pi/models.json` are copies of pi's catalog. After a pi update that
  changes prices or limits, refresh them from `pi-ai`'s `providers/data/anthropic.json`.

## Qwen4 (remote server)

Provider `qwen-local` (the name is historical), model `qwen4-35b-a3b`, at
`https://bobey-zero.tailb6b4fc.ts.net/v1`: a friend's machine. The URL is reachable from anywhere (no
Tailscale needed here), so only the key protects it.

- **Add the key:** `~/Shop/config/pi/scripts/set-api-key.sh qwen-local` (hidden input, checked against the server,
  stored in `~/.pi/agent/auth.json`). Without it the Qwen roles fail.
- **Context window:** pi asks the server at every start and uses what it serves (1,048,576 tokens today), else the
  number in `pi/models.json`. Output is limited to 8,192 tokens, no thinking.
- **The server must be reachable.** If it is not, Qwen roles fail with a connection error (there is no fallback for them).
- **Use it for a chat:** `/model`, search "qwen", or `pi --model qwen-local/qwen4-35b-a3b`.

## DeepInfra

An optional provider for other open models.

- **Add the key:** `~/Shop/config/pi/scripts/set-api-key.sh deepinfra`. Until then its models are hidden.
- **Use it:** `/model`, search "deepinfra", or give a role `"model": "deepinfra/deepseek-ai/DeepSeek-V4.1-Flash"`.

Prices are per million tokens:

| Model | In / out | Context | Thinking |
|---|---|---|---|
| `deepseek-ai/DeepSeek-V4.1-Flash` | $0.20 / $0.60 | 1M | always on |
| `deepseek-ai/DeepSeek-V4-Pro` | $1.30 / $2.60 | 1M | always on |
| `moonshotai/Kimi-K3.1-Pro` | $2.00 / $10.00 | 1M | always on |
| `zai-org/GLM-5.3` | $0.90 / $4.00 | 1M | always on |
| `Qwen/Qwen3.8-Max` | $1.65 / $4.95 | 256K | off/low/medium/high |
| `MiniMaxAI/MiniMax-M3` | $0.28 / $1.10 | 512K | always on |
| `openai/gpt-oss-120b` | $0.04 / $0.17 | 128K | off/low/medium/high |

- **Change the list:** `node ~/Shop/config/pi/scripts/deepinfra-models.mjs list [filter]` shows what is available
  (`*` = configured); `add <id>...`, `remove <id>...`, `refresh` (prices and context). Then `/reload`.
- The thinking settings follow DeepInfra's tags and were not all tried live. If a model rejects a request with an
  error about `reasoning_effort` or `reasoning_content`, edit its `compat` in `pi/models.json`.

## Fallbacks

There is one: **a subagent on Opus 5.6 falls back to Sonnet 5.6**. It happens once, and only if Opus did no work yet:
no login, a provider error (quota, overload), or Opus declined the request. The report says that it switched and why.

Everything else stops and shows the reason, and you decide:

| What stopped | What you see | Go on with |
|---|---|---|
| your conversation | a message with the reason; the conversation is kept | `continue`, another model (`Alt+M`), or rephrase (`/tree`) |
| a subagent | the reason at the top of the batch result; pi asks you instead of switching by itself | tell pi which model to use, or change the role with `/orchestra` |
| a role whose model has no login | nothing starts; pi names the role and the model | `/login`, a key, or `/orchestra` |

In `/rpi auto` nobody can be asked: the orchestrator does the work itself or leaves it out, and reports it.
More steps can be added under `fallbacks` in `orchestra.json` (a chain of at most 3).

## Discovery roles

[Idea discovery](../pi/skills/idea-discovery/README.md) was designed for several model families: a very strong
model (Fable) for the three key decisions, Opus as the red team, Gemini for ideas and audits, a cheap model for the
rest. Today all of these roles run on Qwen. To use the designed setup, set `strategist`, `red-team`,
`ideator` and `experiment-auditor` with `/orchestra`.

## `orchestra.json` reference

| Key | Default | Meaning |
|---|---|---|
| `orchestrator` | `{}` (shipped: `{model: anthropic-api/claude-sonnet-5-6, thinking: high}`) | model/thinking of the main session during `/rpi` (falls back to the current model if unavailable); the previous model is restored when the run ends |
| `providerOutsideRpi` | `{}` (shipped: `{"anthropic-api": "anthropic"}`) | provider swaps for subagents started outside an `/rpi` run |
| `defaults` | `{}` (shipped: the Qwen model, thinking off) | fallback for roles without an entry |
| `roles.<name>` | see `pi/orchestra.json` or `/orchestra show` | `{model: "provider/id", thinking: "off…max"}` per role |
| `defaultMode` | `human` | mode preselected by `/rpi <task>` |
| `maxConcurrency` | 4 | subagents running at once (per pi process); the Qwen server may serve fewer at once, the rest queue |
| `maxParallelTasks` | 8 | tasks per `subagent` call |
| `maxDepth` | 2 | main → subagent → sub-subagent |
| `questionTimeoutMinutes` | `{auto: 20, human: 240}` | how long a subagent waits for an answer |
| `taskTimeoutMinutes` | 90 | kill a subagent after this much working time (0 = never); time spent waiting for an answer to its question does not count |
| `fallbacks` | `{}` (shipped: see [Fallbacks](#fallbacks)) | `"provider/model": "provider/model"` - used when a model is unavailable, fails or declines before any work |
| `artifactsDir` | `thoughts` | where research/plans/runs go (per project) |
| `persistSubagentSessions` | true | keep subagent session files |
| `budgetCeiling` | 6 | hard max of a review budget (the task size sets the starting values) |
| `autoNudges` | 3 | nudges for a stalled auto flow |
| `contextCompactPercent` | 60 | orchestrator context % that triggers intentional compaction (0 = off) |
| `contextCompactTokens` | 150000 | the same as an absolute size; whichever comes first (0 = off). Keeps 1M-token orchestrators cheap |
| `sandbox` | on; network for gatherer, experimenter, experiment-auditor, worker, ralph | [the sandboxed shell](pi.md#the-sandbox) of subagents: `enabled`, `network` (roles), `writable` (extra folders) |
| `ralph` | 25 iterations, `<promise>COMPLETE</promise>`, 3 failures | Ralph defaults |

Keys that start with `$` are ignored, so they can park settings you want to restore later.
