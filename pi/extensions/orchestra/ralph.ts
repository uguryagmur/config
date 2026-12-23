/**
 * ralph_loop: run the same prompt over and over, each time in a fresh context.
 *
 * Every iteration is a new child pi process that re-reads the prompt file (so
 * you can tune it while the loop runs). State lives in files the prompt points
 * to (plan, specs, AGENT.md), never in the context window.
 *
 * Stops on: completion marker in the final message, max iterations, N failures
 * in a row, a STOP file (<artifacts>/ralph/STOP), or Esc.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { discoverAgents } from "./agents.ts";
import { loadConfig } from "./config.ts";
import { recordUsage } from "./costs.ts";
import { ChildAgent, setConcurrencyLimit } from "./runner.ts";
import {
	addUsage,
	emptyUsage,
	childExtensionArgs,
	formatDuration,
	oneLine,
	readIdentity,
	THINKING_LEVELS,
	timestampId,
	type UsageStats,
} from "./shared.ts";
import { childPrompt, resolveModel } from "./subagent.ts";

interface Iteration {
	n: number;
	status: string;
	durationMs: number;
	cost: number;
	commits: number;
	summary: string;
	complete: boolean;
}

interface RalphDetails {
	runDir: string;
	iterations: Iteration[];
	state: "running" | "complete" | "stopped" | "max" | "failed" | "aborted";
	reason?: string;
	usage: UsageStats;
}

const AUTO_ANSWER =
	"Nobody can answer: this is an unattended ralph loop. Decide yourself (prefer the option that matches the specs and is easy to reverse), write the decision and why into the plan file, and continue.";

export function registerRalph(pi: ExtensionAPI) {
	const identity = readIdentity();

	pi.registerTool({
		name: "ralph_loop",
		label: "Ralph loop",
		description:
			"Run a Ralph loop: the prompt file is given to a fresh subagent again and again (one item per iteration) until it prints the completion marker, the iteration limit is hit, it fails repeatedly, or a STOP file appears. Set up PROMPT.md, the plan and AGENT.md first (see the ralph-loop skill).",
		promptSnippet: "Run an unattended Ralph loop over a prompt file (fresh context per iteration)",
		parameters: Type.Object({
			prompt_file: Type.Optional(Type.String({ description: "Prompt file (default PROMPT.md)" })),
			max_iterations: Type.Optional(Type.Number({ description: "Iteration limit (default from orchestra.json, 25)" })),
			completion_marker: Type.Optional(Type.String({ description: "Text that ends the loop (default <promise>COMPLETE</promise>)" })),
			agent: Type.Optional(Type.String({ description: "Agent role for iterations (default ralph)" })),
			model: Type.Optional(Type.String({ description: "provider/model-id. Omit: every iteration runs on the current session model (the one the user chose with /model). Set only when the user asked for another one in the chat" })),
			thinking: Type.Optional(StringEnum(THINKING_LEVELS as [string, ...string[]], { description: "Omit: the current thinking level. Set only when the user asked for another one in the chat" })),
		}),
		renderCall(args, theme) {
			return new Text(
				theme.fg("toolTitle", theme.bold("ralph_loop ")) + theme.fg("accent", args.prompt_file ?? "PROMPT.md") + theme.fg("dim", ` ≤${args.max_iterations ?? "default"} iterations`),
				0,
				0,
			);
		},
		renderResult(result, options, theme) {
			const d = result.details as RalphDetails | undefined;
			if (!d) return new Text(result.content[0]?.type === "text" ? result.content[0].text : "", 0, 0);
			const icon = d.state === "complete" ? theme.fg("success", "✓") : d.state === "running" ? theme.fg("warning", "⏳") : theme.fg("warning", "■");
			let text = `${icon} ralph ${d.state}: ${d.iterations.length} iteration(s)${d.usage.cost ? theme.fg("dim", `  $${d.usage.cost.toFixed(2)}`) : ""}${d.reason ? theme.fg("muted", `  ${d.reason}`) : ""}`;
			const shown = options.expanded ? d.iterations : d.iterations.slice(-6);
			for (const it of shown) {
				const c = it.status === "completed" ? "success" : "error";
				text += `\n ${theme.fg(c, String(it.n).padStart(3))} ${theme.fg("dim", formatDuration(it.durationMs).padStart(6))}${it.commits ? theme.fg("accent", ` +${it.commits}c`) : ""} ${oneLine(it.summary, 90)}`;
			}
			text += `\n${theme.fg("muted", `logs: ${d.runDir}`)}`;
			return new Text(text, 0, 0);
		},
		async execute(_id, params, signal, onUpdate, ctx) {
			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
			setConcurrencyLimit(config.maxConcurrency);
			const promptFile = path.resolve(ctx.cwd, params.prompt_file ?? "PROMPT.md");
			if (!fs.existsSync(promptFile)) {
				return {
					content: [{ type: "text" as const, text: `Prompt file not found: ${promptFile}. Set up the loop first (ralph-loop skill).` }],
					details: undefined,
					isError: true,
				};
			}
			const agents = discoverAgents(ctx.cwd, ctx.isProjectTrusted());
			const def = agents.get(params.agent ?? "ralph");
			if (!def) {
				return {
					content: [{ type: "text" as const, text: `Unknown agent "${params.agent}". Available: ${[...agents.keys()].join(", ")}` }],
					details: undefined,
					isError: true,
				};
			}
			const max = Math.max(1, Math.floor(params.max_iterations ?? config.ralph.maxIterations));
			const marker = params.completion_marker ?? config.ralph.completionMarker;
			const root = path.resolve(ctx.cwd, config.artifactsDir, "ralph");
			const runDir = path.join(root, timestampId());
			fs.mkdirSync(runDir, { recursive: true });
			const stopFile = path.join(root, "STOP");
			const sessionDir = config.persistSubagentSessions ? path.join(getAgentDir(), "orchestra", "sessions", `ralph-${path.basename(runDir)}`) : undefined;
			const resolved = resolveModel(ctx, config, def, { model: params.model, thinking: params.thinking as string | undefined }, false, { inherit: true });
			if (resolved.problem) {
				return { content: [{ type: "text" as const, text: `Nothing was started: ${resolved.problem}. Tell the user and let them choose a model.` }], details: undefined, isError: true };
			}
			const delegate = def.delegate && identity.depth + 2 <= config.maxDepth;
			const tools = def.tools ? [...new Set([...def.tools, "ask_parent", ...(delegate ? ["subagent", "subagent_continue"] : [])])] : undefined;

			const details: RalphDetails = { runDir, iterations: [], state: "running", usage: emptyUsage() };
			const logLine = (line: string) => fs.appendFileSync(path.join(runDir, "log.md"), `${line}\n`, "utf8");
			logLine(`# Ralph run ${path.basename(runDir)}\n\n- prompt: ${promptFile}\n- max: ${max}\n- marker: ${marker}\n- model: ${resolved.model ?? "inherit"} / ${resolved.thinking ?? "inherit"}\n`);
			const update = () =>
				onUpdate?.({
					content: [{ type: "text", text: `ralph: ${details.iterations.length}/${max} iterations` }],
					details: { ...details, iterations: [...details.iterations] },
				});

			const gitHead = async () => (await pi.exec("git", ["rev-parse", "HEAD"], { cwd: ctx.cwd, timeout: 5000 })).stdout.trim();
			let failures = 0;
			for (let n = 1; n <= max; n++) {
				if (signal?.aborted) {
					details.state = "aborted";
					break;
				}
				if (fs.existsSync(stopFile)) {
					fs.rmSync(stopFile, { force: true });
					details.state = "stopped";
					details.reason = "STOP file found";
					break;
				}
				const prompt = fs.readFileSync(promptFile, "utf8");
				const before = await gitHead();
				const crumb = `${identity.path} > ralph#${n}`;
				const child = new ChildAgent({
					label: `ralph#${n}`,
					role: def,
					task: `${prompt}\n\n---\nRalph loop iteration ${n} of ${max}. You start with a fresh context: everything you know comes from the files above. Do ONE item, verify it, record progress in the plan, commit. Only if every item of the plan is complete and verified, end your final message with this exact line:\n${marker}`,
					cwd: ctx.cwd,
					systemPrompt: childPrompt({ def, crumb, depth: identity.depth + 1, mode: "auto", delegate }),
					model: resolved.model,
					thinking: resolved.thinking,
					tools,
					mode: "auto",
					depth: identity.depth + 1,
					crumb,
					sessionDir,
					approveProject: ctx.isProjectTrusted(),
					delegate,
					questionTimeoutMs: 60_000,
					taskTimeoutMs: config.taskTimeoutMinutes * 60_000,
					autoAnswer: AUTO_ANSWER,
					extraArgs: childExtensionArgs(pi),
				});
				const onAbort = () => child.abort("ralph loop aborted");
				signal?.addEventListener("abort", onAbort, { once: true });
				let ticks = 0;
				const tick = setInterval(() => {
					update();
					if (++ticks % 3 === 0) recordUsage(pi, child.ledger); // keeps the footer's total live
				}, 2000);
				await child.start(signal);
				await child.done;
				clearInterval(tick);
				recordUsage(pi, child.ledger);
				signal?.removeEventListener("abort", onAbort);

				const output = child.finalText();
				const after = await gitHead();
				let commits = 0;
				if (before && after && before !== after) {
					const count = await pi.exec("git", ["rev-list", "--count", `${before}..${after}`], { cwd: ctx.cwd, timeout: 5000 });
					commits = Number.parseInt(count.stdout.trim(), 10) || 0;
				}
				const complete = child.status === "completed" && output.includes(marker);
				const it: Iteration = {
					n,
					status: child.status,
					durationMs: (child.endedAt ?? Date.now()) - (child.startedAt ?? Date.now()),
					cost: child.usage.cost,
					commits,
					summary: child.status === "completed" ? output.split("\n").find((l) => l.trim()) ?? "(no output)" : (child.error ?? child.status),
					complete,
				};
				details.iterations.push(it);
				details.usage = addUsage(details.usage, child.usage);
				fs.writeFileSync(
					path.join(runDir, `iter-${String(n).padStart(3, "0")}.md`),
					`# Iteration ${n} - ${child.status}\n\n- duration: ${formatDuration(it.durationMs)}\n- cost: $${it.cost.toFixed(3)}\n- commits: ${commits}\n- session: ${child.sessionFile ?? "-"}\n${child.error ? `- error: ${child.error}\n` : ""}\n${output}\n`,
					"utf8",
				);
				logLine(`- ${n}: ${child.status} ${formatDuration(it.durationMs)} $${it.cost.toFixed(3)} +${commits} commits - ${oneLine(it.summary, 120)}`);
				update();
				if (child.status === "aborted" || signal?.aborted) {
					details.state = "aborted";
					break;
				}
				if (complete) {
					details.state = "complete";
					details.reason = "completion marker found";
					break;
				}
				failures = child.status === "completed" ? 0 : failures + 1;
				if (failures >= config.ralph.maxConsecutiveFailures) {
					details.state = "failed";
					details.reason = `${failures} failed iterations in a row`;
					break;
				}
				if (n === max) {
					details.state = "max";
					details.reason = `iteration limit ${max} reached`;
				}
			}
			logLine(`\nEnded: ${details.state}${details.reason ? ` (${details.reason})` : ""}, $${details.usage.cost.toFixed(2)}`);
			const table = details.iterations
				.map((it) => `${it.n}. ${it.status} ${formatDuration(it.durationMs)} $${it.cost.toFixed(3)}${it.commits ? ` +${it.commits} commits` : ""} - ${oneLine(it.summary, 140)}`)
				.join("\n");
			return {
				content: [
					{
						type: "text" as const,
						text: `Ralph loop ${details.state}${details.reason ? ` (${details.reason})` : ""} after ${details.iterations.length} iteration(s), $${details.usage.cost.toFixed(2)}.\nLogs: ${runDir}\n\n${table}`,
					},
				],
				details,
			};
		},
	});
}
