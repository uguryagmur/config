/**
 * orchestra - subagents, question escalation, file ownership, the rpi-flow
 * state machine and Ralph loops for pi.
 *
 *   subagent / subagent_continue   run agents (parallel, owned files, questions)  subagent.ts
 *   ask_parent + ownership guard   child side of the protocol                     parent.ts
 *   rpi_* tools + /rpi             research -> plan -> implement flow             rpi.ts
 *   ralph_loop                     fresh-context loop over PROMPT.md              ralph.ts
 *   /orchestra                     models & thinking per role                     commands.ts
 *
 * Docs: ~/Shop/config/docs/pi.md
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { registerCommands } from "./commands.ts";
import { loadConfig } from "./config.ts";
import { registerChildSide } from "./parent.ts";
import { registerRalph } from "./ralph.ts";
import { loadState, RPI_TOOLS, type RpiState, registerRpi, renderWidget, saveState, summary } from "./rpi.ts";
import { readIdentity } from "./shared.ts";
import { abortAllBatches, type Host, openBatches, registerSubagentTools } from "./subagent.ts";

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

	registerChildSide(pi, host);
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

		// Unattended flows must not stall when the model ends its turn early.
		pi.on("agent_settled", async (event, ctx) => {
			refresh(ctx);
			if (event.aborted) return;
			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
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
		abortAllBatches("parent session ended");
	});
}
