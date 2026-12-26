/**
 * The brief check: no agent changes files or delegates before it has stated the goal, the reason,
 * the definition of done and the limits of its task, asking for whatever is missing.
 *
 * `task_brief` records the four; a tool_call guard blocks edit/write/subagent/ralph_loop until then.
 * A new message from the user starts a new task, so the brief is dropped with it. The extension can
 * only check that each point is there; whether it is true is the model's job, which is why it has to
 * name what it inferred under `assumed`. `bash` is not blocked: reading the project needs it.
 * PI_BRIEF=0 turns the guard off.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { oneLine } from "./shared.ts";

export interface Brief {
	goal: string;
	reason: string;
	done: string[];
	limits: string[];
	assumed: string[];
}

export const GUARDED_TOOLS = ["edit", "write", "subagent", "ralph_loop"];

/** Answers that only say the point is missing. */
const PLACEHOLDER = /^(\?+|-+|tbd|todo|unknown|unclear|none|n\/?a|not (given|stated|specified|provided))\.?$/i;

/** The names of the points that are empty or a placeholder. */
export function missingPoints(b: Brief): string[] {
	const bad = (s: string) => !s.trim() || PLACEHOLDER.test(s.trim());
	return [
		...(bad(b.goal) ? ["goal"] : []),
		...(bad(b.reason) ? ["reason"] : []),
		...(!b.done.length || b.done.some(bad) ? ["definition of done"] : []),
		...(!b.limits.length || b.limits.some(bad) ? ["limits"] : []),
	];
}

export interface BriefHooks {
	/** Called for every brief the agent records, before the tool returns. */
	recorded?: (ctx: ExtensionContext) => Promise<void> | void;
}

export function registerBrief(pi: ExtensionAPI, hooks: BriefHooks = {}) {
	let brief: Brief | undefined;

	pi.registerTool({
		name: "task_brief",
		label: "Task brief",
		description:
			"Record what the current task is before changing anything: its goal, the reason for it, the definition of done and the limits. edit, write, subagent and ralph_loop are refused until this is recorded.",
		promptSnippet: "State goal, reason, definition of done and limits before starting to work",
		promptGuidelines: [
			"Before you change files, delegate or start a loop, check that the task gives you four things: the goal, the reason for it, how to tell it is done, and the limits (what must not change or happen). They decide the small choices you make on the way, and the final report is measured against them. Record them with task_brief. Take a point from the request, the task documents or the repository only when it is clearly there, and name it under `assumed`. For anything still missing, ask first with ask_parent: one question for all gaps, each with your proposed answer. When nobody can answer, assume the option that is easiest to undo and name it under `assumed`. A question that only needs an answer needs no brief.",
		],
		parameters: Type.Object({
			goal: Type.String({ description: "What has to be achieved, one sentence" }),
			reason: Type.String({ description: "Why it is wanted: the problem it solves" }),
			done: Type.Array(Type.String(), { description: "Definition of done: one checkable statement per item" }),
			limits: Type.Array(Type.String(), { description: "What must not change or happen, and the budget if there is one" }),
			assumed: Type.Array(Type.String(), { description: "Every point above that you inferred, and from what. [] if all were given" }),
		}),
		renderCall(args, theme) {
			let text = `${theme.fg("toolTitle", theme.bold("task_brief "))}${theme.fg("accent", oneLine(args.goal ?? "", 90))}`;
			for (const d of (args.done ?? []).slice(0, 8)) text += `\n  ${theme.fg("muted", "□")} ${theme.fg("dim", oneLine(d, 100))}`;
			for (const a of (args.assumed ?? []).slice(0, 4)) text += `\n  ${theme.fg("warning", `assumed: ${oneLine(a, 100)}`)}`;
			return new Text(text, 0, 0);
		},
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const next = params as Brief;
			const missing = missingPoints(next);
			if (missing.length) {
				return {
					content: [{ type: "text" as const, text: `Not recorded: ${missing.join(", ")} missing. Ask for ${missing.length > 1 ? "them" : "it"} with ask_parent (your proposed answer included), then call task_brief again.` }],
					details: { missing },
					isError: true,
				};
			}
			brief = next;
			await hooks.recorded?.(ctx);
			const list = next.done.map((d, i) => `${i + 1}. ${d}`).join("\n");
			return { content: [{ type: "text" as const, text: `Recorded. Done means:\n${list}` }], details: { brief: next } };
		},
	});

	pi.on("tool_call", async (event) => {
		if (brief || process.env.PI_BRIEF === "0" || !GUARDED_TOOLS.includes(event.toolName)) return;
		// a session started with a tool list that leaves task_brief out must not dead-lock
		if (!pi.getActiveTools().includes("task_brief")) return;
		return {
			block: true,
			reason: "Record the task first with task_brief: goal, reason, definition of done and limits. Ask with ask_parent for whatever the request and the repository do not clearly give.",
		};
	});

	const drop = () => {
		brief = undefined;
	};
	pi.on("before_agent_start", async (event) => {
		if (event.messageType === "user") drop();
	});
	pi.on("session_start", async () => drop());

	return { current: () => brief };
}
