/**
 * The brief check: no agent changes files or delegates before it has stated the goal, the reason,
 * the definition of done and the limits of its task, asking for whatever is missing.
 *
 * `task_brief` records the four; a tool_call guard blocks edit/write/subagent/ralph_loop until then.
 * Delegating work that only reads (a review, a search) changes nothing and needs no brief.
 * A new message from the user starts a new task, so the brief is dropped with it.
 *
 * A model fills an empty field with something plausible (seen: a reason and limits nobody gave), so
 * reason, done and limits each need a quote, and the quote has to be found in what others said or in
 * the project: user messages, the task, answers, files read. The model's own text does not count.
 * Without a quote it has to ask; only when nobody can answer is the point recorded as assumed.
 * `bash` is not blocked: reading the project needs it. PI_BRIEF=0 turns the guard off.
 */
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { loadConfig } from "./config.ts";
import { oneLine } from "./shared.ts";

export interface Brief {
	goal: string;
	reason: string;
	done: string[];
	limits: string[];
	assumed: string[];
}

export const GUARDED_TOOLS = ["edit", "write", "subagent", "ralph_loop"];

/** Points that need a source. The goal is the request itself, so it needs none. */
const QUOTED = ["reason", "done", "limits"] as const;
type Quotes = Record<(typeof QUOTED)[number], string>;
const NAMES = { reason: "reason", done: "definition of done", limits: "limits" };
/** Shorter fragments ("yes", "file") are found anywhere and support nothing. */
const MIN_QUOTE = 8;
/** Tool results that repeat what the model itself wrote. */
const OWN_RESULTS = new Set(["task_brief", "task_report", "edit", "write"]);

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

const squash = (s: string) => s.replace(/[`*"']/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const textOf = (content: unknown): string =>
	typeof content === "string" ? content : Array.isArray(content) ? content.map((c) => (c?.type === "text" ? c.text : "")).join("\n") : "";

const ANSWERED = new Set(["user", "parent"]);

/** A question since the last message of the user got no answer (timeout, dismissed, nobody there): asking again is pointless. */
export function unanswered(entries: readonly any[]): boolean {
	let result = false;
	for (const e of entries) {
		const m = e.type === "message" ? e.message : undefined;
		if (m?.role === "user") result = false;
		if (m?.role === "toolResult" && m.toolName === "ask_parent" && m.details?.answeredBy) result = !ANSWERED.has(m.details.answeredBy);
	}
	return result;
}

/**
 * Everything in the session that the agent did not write itself. A question the agent asked counts
 * once somebody answered it, because "yes" agrees to the words of the question.
 */
export function sources(entries: readonly any[], contextFiles: string[] = []): string {
	const out = [...contextFiles];
	const asked = new Map<string, string>();
	for (const e of entries) {
		if (e.type === "custom_message") out.push(textOf(e.content));
		if (e.type !== "message") continue;
		const m = e.message;
		if (m.role === "user") out.push(textOf(m.content));
		if (m.role === "assistant") {
			for (const c of Array.isArray(m.content) ? m.content : []) {
				if (c.type === "toolCall" && c.name === "ask_parent") asked.set(c.id, [c.arguments?.question, ...(c.arguments?.options ?? [])].join("\n"));
			}
		}
		if (m.role === "toolResult" && !m.isError && !OWN_RESULTS.has(m.toolName)) {
			if (m.toolName === "ask_parent") {
				if (!ANSWERED.has(m.details?.answeredBy)) continue;
				out.push(asked.get(m.toolCallId) ?? "");
			}
			out.push(textOf(m.content));
		}
	}
	return squash(out.join("\n"));
}

/** The quoted points that nothing supports. */
export const unsupported = (quotes: Quotes, haystack: string) =>
	QUOTED.filter((k) => {
		const q = squash(quotes[k] ?? "");
		return q.length < MIN_QUOTE || !haystack.includes(q);
	});

export interface BriefHooks {
	/** False when no user or parent agent will answer a question (unattended runs). */
	canAsk?: (ctx: ExtensionContext) => boolean;
	/** True for a `subagent` call whose tasks cannot change files. */
	readOnly?: (input: unknown, ctx: ExtensionContext) => boolean;
	/** Called for every brief the agent records, before the tool returns. */
	recorded?: (ctx: ExtensionContext) => Promise<void> | void;
}

/** Writing down where the work stands is not doing it: the handoff skill needs no brief. */
function isHandoff(input: unknown, ctx: ExtensionContext): boolean {
	const file = (input as { path?: unknown })?.path;
	if (typeof file !== "string") return false;
	const dir = path.resolve(ctx.cwd, loadConfig(ctx.cwd, ctx.isProjectTrusted()).artifactsDir, "handoffs");
	return path.resolve(ctx.cwd, file.replace(/^@/, "")).startsWith(dir + path.sep);
}

export function registerBrief(pi: ExtensionAPI, hooks: BriefHooks = {}) {
	let brief: Brief | undefined;
	let contextFiles: string[] = [];
	/** A subagent's file ownership: a limit it was given in its system prompt. */
	let ownership = "";

	pi.registerTool({
		name: "task_brief",
		label: "Task brief",
		// calls of the same turn wait: the report's "before" snapshot must not see their changes
		executionMode: "sequential",
		description:
			"Record what the current task is before changing anything: its goal, the reason for it, the definition of done and the limits. edit, write, ralph_loop and subagents that may write are refused until this is recorded.",
		promptSnippet: "State goal, reason, definition of done and limits before starting to work",
		promptGuidelines: [
			"Before you change files, delegate such changes or start a loop, check that you were given four things: the goal, the reason for it, how to tell it is done, and the limits (what must not change or happen). They decide the small choices you make on the way, and the final report is measured against them. Record them with task_brief, quoting for reason, done and limits the words that state them: from the request, your brief, an answer, or a project file you read. A plausible guess is not one of those, and the quote is checked. For everything that has no quote, ask before you start: one ask_parent question that names every gap, each with your proposed answer. A question that only needs an answer needs no brief, and neither does delegating work that only reads (a review, a search).",
		],
		parameters: Type.Object({
			goal: Type.String({ description: "What has to be achieved, one sentence" }),
			reason: Type.String({ description: "Why it is wanted: the problem it solves" }),
			done: Type.Array(Type.String(), { description: "Definition of done: one checkable statement per item" }),
			limits: Type.Array(Type.String(), { description: "What must not change or happen, and the budget if there is one" }),
			quotes: Type.Object(
				{
					reason: Type.String({ description: 'Verbatim words that state the reason; "" if nobody did' }),
					done: Type.String({ description: 'Verbatim words that state when it is done; "" if nobody did' }),
					limits: Type.String({ description: 'Verbatim words that state the limits; "" if nobody did' }),
				},
				{ description: "Copied from the request, your brief, an answer or a project file, never your own words" },
			),
			assumed: Type.Array(Type.String(), { description: "Other things you inferred that the user should know. [] if none" }),
		}),
		renderCall(args, theme) {
			let text = `${theme.fg("toolTitle", theme.bold("task_brief "))}${theme.fg("accent", oneLine(args.goal ?? "", 90))}`;
			for (const d of (args.done ?? []).slice(0, 8)) text += `\n  ${theme.fg("muted", "□")} ${theme.fg("dim", oneLine(d, 100))}`;
			for (const a of (args.assumed ?? []).slice(0, 4)) text += `\n  ${theme.fg("warning", `assumed: ${oneLine(a, 100)}`)}`;
			return new Text(text, 0, 0);
		},
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const { quotes, ...next } = params as Brief & { quotes: Quotes };
			const missing = missingPoints(next);
			if (missing.length) {
				return {
					content: [{ type: "text" as const, text: `Not recorded: ${missing.join(", ")} missing. Ask for ${missing.length > 1 ? "them" : "it"} with ask_parent (your proposed answer included), then call task_brief again. If someone said there are none, write that out, e.g. "no limits (user)".` }],
					details: { missing },
					isError: true,
				};
			}
			const open = unsupported(quotes, sources(ctx.sessionManager.getBranch(), [...contextFiles, ownership]));
			if (open.length) {
				const names = open.map((k) => NAMES[k]).join(", ");
				if ((hooks.canAsk?.(ctx) ?? true) && !unanswered(ctx.sessionManager.getBranch())) {
					return {
						content: [{ type: "text" as const, text: `Not recorded: nothing that was said or read supports the ${names}. Ask for ${open.length > 1 ? "all of them in ONE ask_parent question" : "it with ask_parent"}, with your proposed answer, then call task_brief again and quote the answer (or your proposal, once accepted). If a project file does state it, read that file and quote it.` }],
						details: { missing: open },
						isError: true,
					};
				}
				next.assumed = [...next.assumed, ...open.map((k) => `${NAMES[k]} (nobody could be asked): ${[next[k]].flat().join("; ")}`)];
			}
			brief = next;
			await hooks.recorded?.(ctx);
			const list = next.done.map((d, i) => `${i + 1}. ${d}`).join("\n");
			return { content: [{ type: "text" as const, text: `Recorded. Done means:\n${list}` }], details: { brief: next } };
		},
	});

	pi.on("tool_call", async (event, ctx) => {
		if (brief || process.env.PI_BRIEF === "0" || !GUARDED_TOOLS.includes(event.toolName)) return;
		if ((event.toolName === "write" || event.toolName === "edit") && isHandoff(event.input, ctx)) return;
		if (event.toolName === "subagent" && hooks.readOnly?.(event.input, ctx)) return;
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
		contextFiles = (event.systemPromptOptions?.contextFiles ?? []).map((f) => f.content);
		ownership = event.systemPrompt?.match(/^- File ownership: .*$/m)?.[0] ?? "";
	});
	pi.on("session_start", async () => drop());

	return { current: () => brief };
}
