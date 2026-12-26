/**
 * orchestra - subagents, question escalation, file ownership, the rpi-flow
 * state machine and Ralph loops for pi.
 *
 *   subagent / subagent_continue   run agents (parallel, owned files, questions)  subagent.ts
 *   ask_parent + ownership guard   child side of the protocol                     parent.ts
 *   task_brief + guard             goal, reason, done, limits before any change   brief.ts
 *   sandboxed bash                 child side: owned paths writable, network by role  sandbox.ts
 *   locked holdout                 discovery: hidden until release_holdout        holdout.ts
 *   rpi_* tools + /rpi             research -> plan -> implement flow             rpi.ts
 *   intentional compaction         orchestrator context at N% -> handoff.md       index.ts
 *   ralph_loop                     fresh-context loop over PROMPT.md              ralph.ts
 *   /orchestra                     models & thinking per role                     commands.ts
 *   /cost + report per request     who spent what, subagents included             costs.ts
 *   task_report                    goals, files, pictures, needs, problems        report.ts
 *
 * Docs: ~/Shop/config/docs/pi.md (daily use), rpi.md (the flow), pi-models.md (orchestra.json)
 */
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { discoverAgents, onlyReads } from "./agents.ts";
import { registerBrief } from "./brief.ts";
import { registerCommands } from "./commands.ts";
import { contextPressure, loadConfig } from "./config.ts";
import { registerCosts } from "./costs.ts";
import { registerHoldout } from "./holdout.ts";
import { registerChildSide } from "./parent.ts";
import { registerRalph } from "./ralph.ts";
import { registerTaskReport } from "./report.ts";
import { registerReports } from "./reports.ts";
import { loadState, RPI_TOOLS, type RpiState, registerRpi, renderWidget, saveState, summary } from "./rpi.ts";
import { registerSandbox } from "./sandbox.ts";
import { readIdentity } from "./shared.ts";
import { abortAllBatches, collectUsage, type Host, openBatches, registerSubagentTools } from "./subagent.ts";

export default function orchestra(pi: ExtensionAPI) {
	const identity = readIdentity();
	const top = identity.depth === 0;
	let rpi: RpiState | undefined;
	let batchNudges = 0; // nudges about running subagent batches outside a flow

	const host: Host = {
		mode: (ctx) => identity.mode ?? (rpi?.status === "active" ? rpi.mode : ctx.hasUI ? "human" : "auto"),
		runDir: () => (rpi?.status === "active" ? rpi.runDir : undefined),
	};

	const batchLines = () =>
		openBatches()
			.filter((b) => b.running > 0)
			.map((b) => `subagents ${b.id}: ${b.running} running${b.waiting ? `, ${b.waiting} waiting for an answer (subagent_continue)` : ""}`);

	const refresh = (ctx: ExtensionContext) => {
		if (top) renderWidget(ctx, rpi, batchLines());
	};

	const setTools = (on: boolean) => {
		const active = new Set(pi.getActiveTools());
		for (const t of RPI_TOOLS) on ? active.add(t) : active.delete(t);
		pi.setActiveTools([...active]);
	};

	// The model declined, or its provider failed for good: say why and how to go on by hand.
	if (top) {
		let stopped: { model: string; reason: string } | undefined;
		pi.on("agent_end", async (event) => {
			const last = event.messages.findLast((m) => m.role === "assistant");
			stopped = last?.stopReason === "error" ? { model: last.model, reason: last.errorMessage ?? "no reason given" } : undefined;
		});
		pi.on("agent_settled", async (event, ctx) => {
			if (stopped && !event.aborted && ctx.hasUI) {
				ctx.ui.notify(`${stopped.model} stopped: ${stopped.reason}\nYour conversation is kept. Send "continue" to try again, choose another model first (Alt+M), or go back and rephrase (/tree).`, "warning");
			}
			stopped = undefined;
		});
	}

	registerChildSide(pi, host);
	let taskReport: ReturnType<typeof registerTaskReport> | undefined;
	const brief = registerBrief(pi, {
		recorded: (ctx) => taskReport?.started(ctx),
		readOnly: (input, ctx) => onlyReads(input, discoverAgents(ctx.cwd, ctx.isProjectTrusted())),
		// a subagent can always ask its parent; the session at the top only with somebody in front of it
		canAsk: (ctx) => (identity.autoAnswer ? false : !top || (ctx.hasUI && host.mode(ctx) !== "auto")),
	});
	registerHoldout(pi, registerSandbox(pi));
	registerSubagentTools(pi, host);

	if (top) {
		registerRpi(pi, {
			get: () => rpi,
			set: (state, ctx) => {
				rpi = state;
				setTools(state?.status === "active");
				refresh(ctx);
			},
			refresh,
		});
		registerRalph(pi);
		registerCommands(pi);
		registerCosts(pi, () => collectUsage(pi));
		// after registerCosts: the task report is drawn below the costs
		taskReport = registerTaskReport(pi, { brief: brief.current, busy: () => rpi?.status === "active" || batchLines().length > 0 });
		registerReports(pi, () => (rpi ? rpi.runDir : undefined));

		// Restore the flow this session was working on (resume, reload, fork).
		pi.on("session_start", async (_event, ctx) => {
			rpi = undefined;
			for (const entry of ctx.sessionManager.getBranch()) {
				if (entry.type === "custom" && entry.customType === "orchestra-rpi") {
					const dir = (entry.data as { runDir?: string | null } | undefined)?.runDir;
					rpi = dir ? loadState(dir) : undefined;
				}
			}
			setTools(rpi?.status === "active");
			refresh(ctx);
		});

		// Keep the orchestrator oriented even after compaction.
		pi.on("before_agent_start", async (event) => {
			if (event.messageType === "user") batchNudges = 0;
			const sections = { ...(event.systemPromptOptions.sections ?? {}) };
			const lines: string[] = [];
			if (rpi?.status === "active") {
				lines.push(summary(rpi), "Use rpi_status for the current stage instructions. Follow the rpi-flow skill.");
			}
			lines.push(...batchLines());
			if (lines.length) sections.orchestra = lines.join("\n");
			else delete sections.orchestra;
			event.systemPromptOptions.sections = sections;
		});

		// Intentional compaction (ACE-FCA: keep the window at 40-60%). Past the threshold the
		// orchestrator is asked, once, to write handoff.md via rpi_compact; when its turn ends
		// the session is compacted and the flow continues from rpi_status + handoff.md.
		pi.on("turn_end", async (_event, ctx) => {
			if (rpi?.status !== "active") return;
			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
			const pressure = contextPressure(ctx.getContextUsage(), config);
			if (!pressure) return;
			if (!pressure.over) {
				if (rpi.context?.afterCompact) {
					rpi.context.afterCompact = false;
					saveState(rpi);
				}
				return;
			}
			const c = (rpi.context ??= { compactions: 0 });
			if (c.afterCompact) {
				// First reading after a compaction: still above the threshold means compaction cannot help.
				c.afterCompact = false;
				c.disabled = true;
				saveState(rpi);
				if (ctx.hasUI) ctx.ui.notify(`Context is still at ${pressure.describe} after compaction; not enforcing it for this run (raise contextCompactPercent / contextCompactTokens).`, "warning");
				return;
			}
			if (c.nudged || c.requested || c.disabled) return;
			c.nudged = true;
			saveState(rpi);
			pi.sendMessage(
				{
					customType: "orchestra-context",
					content: `Context is at ${pressure.describe}. Finish the step you are on (do not start new subagent work), make sure decisions are in decisions.md / progress.md, then call rpi_compact with your handoff notes and end your turn. You will continue automatically with a fresh context. Until then rpi_transition is refused.`,
					display: true,
				},
				{ deliverAs: "steer" },
			);
		});

		const compactNow = (ctx: ExtensionContext, state: RpiState, withHandoff: boolean) => {
			const c = (state.context ??= { compactions: 0 });
			c.requested = false;
			c.nudged = false;
			c.afterCompact = true;
			c.compactions += 1;
			saveState(state);
			const rel = path.relative(ctx.cwd, state.runDir) || state.runDir;
			if (ctx.hasUI) ctx.ui.notify(`RPI: compacting the orchestrator's context (${c.compactions})…`, "info");
			const resume = () =>
				pi.sendMessage(
					{
						customType: "orchestra-context",
						content: `Context was compacted (intentional compaction ${c.compactions}). Re-orient: call rpi_status${withHandoff ? `, read ${rel}/handoff.md` : ""}, re-read only the artifacts the current stage needs, then continue the flow.`,
						display: true,
					},
					{ triggerTurn: true, deliverAs: "followUp" },
				);
			ctx.compact({
				customInstructions: [
					`This session is the orchestrator of RPI run ${state.id} (stage ${state.stage}${state.phase ? `, phase ${state.phase}/${state.phases.length}` : ""}, ${state.mode} mode). Everything durable is on disk in ${rel}/.`,
					"Keep: the task in one line, the chosen idea, decisions and user instructions not yet written to decisions.md, every file path still in use (verbatim), open subagent batch ids and pending question ids, the exact next step.",
					"Drop: file contents, tool outputs, subagent report bodies (saved in agents/), anything already in the run's documents.",
				].join("\n"),
				onComplete: () => resume(),
				onError: (error) => {
					if (ctx.hasUI) ctx.ui.notify(`Compaction failed: ${error.message}. Continuing without it.`, "warning");
					resume();
				},
			});
		};

		// Unattended flows must not stall when the model ends its turn early.
		pi.on("agent_settled", async (event, ctx) => {
			refresh(ctx);
			if (event.aborted) return;
			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
			if (rpi?.status === "active") {
				if (rpi.context?.requested) return compactNow(ctx, rpi, true);
				// The model ignored the request and the window keeps filling: compact anyway.
				if (rpi.context?.nudged && contextPressure(ctx.getContextUsage(), config)?.forced) {
					return compactNow(ctx, rpi, false);
				}
			}
			const waiting = batchLines();
			const flowOpen = rpi?.status === "active" && rpi.mode === "auto";
			if (!flowOpen && !waiting.length) return;
			if (host.mode(ctx) !== "auto") {
				if (waiting.length && ctx.hasUI) ctx.ui.notify(waiting.join("\n"), "warning");
				return;
			}
			const state = flowOpen ? rpi : undefined;
			const count = state ? state.nudges : batchNudges;
			if (count >= config.autoNudges) {
				if (ctx.hasUI) ctx.ui.notify(`Stopped nudging after ${count} attempts${state ? `; RPI flow is at ${state.stage} - continue with /rpi resume` : ""}.`, "warning");
				return;
			}
			if (state) {
				state.nudges++;
				saveState(state);
			} else {
				batchNudges++;
			}
			const parts = [
				...(flowOpen && state ? [`The RPI flow ${state.id} is not finished (stage ${state.stage}). Continue it now: call rpi_status if unsure what to do next.`] : []),
				...waiting.map((w) => `${w}. Call subagent_continue to collect the results.`),
			];
			pi.sendMessage(
				{ customType: "orchestra-nudge", content: parts.join("\n"), display: true },
				{ triggerTurn: true, deliverAs: "followUp" },
			);
		});
	}

	pi.on("session_shutdown", async () => {
		collectUsage(pi);
		abortAllBatches("parent session ended");
	});
}
