/**
 * The task report: what the user reads after a task that changed something.
 *
 * The agent files it with `task_report`; it is drawn after the cost report of the request, in this
 * order: goals, changed files, pictures, what is needed from the user, what went wrong. The last two
 * matter most and are therefore last, where the screen stops. The goals are the definition of done
 * from task_brief and the file list comes from git, so neither can be quietly shortened.
 * Top-level session only; subagents report in their final message.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { StringEnum } from "@earendil-works/pi-ai";
import { type ExtensionAPI, type ExtensionContext, getPackageDir } from "@earendil-works/pi-coding-agent";
import { Text, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import type { Brief } from "./brief.ts";
import { changedFiles, gitSnapshot } from "./ownership.ts";
import { oneLine } from "./shared.ts";

export const TASK_REPORT_TYPE = "task-report";

export type Status = "done" | "partial" | "not done" | "not reported";
const MARK: Record<Status, string> = { done: "✅", partial: "🟡", "not done": "❌", "not reported": "❔" };

export interface FileRow {
	path: string;
	change?: string;
	added?: number;
	removed?: number;
}

export interface TaskReport {
	goal: string;
	goals: { text: string; status: Status; note?: string }[];
	assumed: string[];
	files: FileRow[];
	diagram?: string;
	pages: string[];
	needs: string[];
	problems: { what: string; why: string }[];
	/** The agent ended without filing a report; only git and the brief are known. */
	missing?: boolean;
}

// ── mermaid ──────────────────────────────────────────────────────────────────

type Art = { plain: string[]; width: number; warnings: string[] };
let renderMermaid: ((source: string) => Art | null | undefined) | undefined;

/** pi's own terminal renderer for Mermaid; undefined when this pi does not ship it. */
export async function loadMermaid() {
	if (renderMermaid) return renderMermaid;
	for (const root of [path.join(getPackageDir(), "..", ".."), path.join(getPackageDir(), "node_modules")]) {
		const entry = path.join(root, "lovely-mermaid", "dist", "index.js");
		if (!fs.existsSync(entry)) continue;
		renderMermaid = (await import(pathToFileURL(entry).href)).render;
		break;
	}
	return renderMermaid;
}

/** A model may hand over the fenced block instead of its content. */
const unfence = (s: string) => s.trim().replace(/^```(?:mermaid)?\s*\n/, "").replace(/\n```$/, "");

// ── drawing ──────────────────────────────────────────────────────────────────

/** Files listed until the report is expanded (Ctrl+O). */
const MAX_FILES = 20;

type Paint = (color: "accent" | "dim" | "muted" | "success" | "warning" | "error" | "text", text: string) => string;
const plain: Paint = (_c, t) => t;

/** The report as terminal lines; without `paint` it is plain text. */
export function reportText(r: TaskReport, width: number, expanded = false, paint: Paint = plain): string[] {
	const out: string[] = [""];
	const w = Math.max(20, width);
	// one bullet, wrapped so that the following lines stay indented under its text
	const bullet = (mark: string, text: string) => {
		const indent = visibleWidth(mark) + 2;
		wrapTextWithAnsi(text, w - indent).forEach((line, i) => out.push(i ? `${" ".repeat(indent)}${line}` : ` ${mark} ${line}`));
	};
	const head = (text: string) => out.push("", paint("accent", text));

	const done = r.goals.filter((g) => g.status === "done").length;
	out.push(paint("accent", `Goals ${done}/${r.goals.length}`) + paint("muted", ` · ${oneLine(r.goal, w - 14)}`));
	for (const g of r.goals) bullet(MARK[g.status], g.note ? `${g.text} ${paint("dim", `— ${g.note}`)}` : g.text);
	for (const a of r.assumed) bullet("✎", paint("warning", `assumed: ${a}`));

	if (r.files.length) {
		head(`Changed files (${r.files.length})`);
		const shown = expanded ? r.files : r.files.slice(0, MAX_FILES);
		for (const f of shown) {
			const size = f.added === undefined ? "" : ` ${paint("success", `+${f.added}`)} ${paint("error", `−${f.removed ?? 0}`)}`;
			bullet("•", `${f.path}${size}  ${f.change ?? paint("warning", "(not described)")}`);
		}
		if (shown.length < r.files.length) out.push(paint("dim", `   … ${r.files.length - shown.length} more (Ctrl+O)`));
	}

	if (r.diagram) {
		head("Picture");
		const art = renderMermaid?.(r.diagram);
		if (art && art.width <= w) out.push(...art.plain.map((l) => ` ${l}`));
		else {
			if (art) out.push(paint("dim", ` needs ${art.width} columns; the source:`));
			out.push(...r.diagram.split("\n").map((l) => truncateToWidth(` ${l}`, w)));
		}
	}
	if (r.pages.length) {
		head("Open in the browser");
		for (const p of r.pages) bullet("•", pathToFileURL(p).href);
	}

	head("Needed from you");
	if (!r.needs.length) out.push(paint("dim", r.missing ? " unknown: the agent filed no report" : " nothing"));
	for (const n of r.needs) bullet("👉", n);

	head("What went wrong");
	if (!r.problems.length) out.push(paint("dim", r.missing ? " unknown: the agent filed no report" : " nothing"));
	for (const p of r.problems) bullet("•", `${p.what} ${paint("dim", `— ${p.why}`)}`);
	return out;
}

// ── registration (top-level session only) ────────────────────────────────────

export interface ReportHooks {
	brief: () => Brief | undefined;
	/** True while the work goes on without the model (running subagents, an open /rpi flow). */
	busy?: () => boolean;
}

export function registerTaskReport(pi: ExtensionAPI, hooks: ReportHooks) {
	/** What the project looked like when the task was recorded. */
	let start: { cwd: string; head?: string; snapshot?: Map<string, string> } | undefined;
	let pending: TaskReport | undefined;
	let delegated = false;
	let reminded = false;
	/** The brief of the unreported work; a new user message drops the live one. */
	let last: Brief | undefined;

	const git = async (cwd: string, ...args: string[]) => {
		const res = await pi.exec("git", args, { cwd, timeout: 20_000 });
		return res.code === 0 ? res.stdout : undefined;
	};

	const reset = () => {
		start = pending = last = undefined;
		delegated = reminded = false;
	};

	/** Files changed since the brief, with line counts against the commit of that moment. */
	async function changes(): Promise<FileRow[]> {
		if (!start?.snapshot) return [];
		const root = (await git(start.cwd, "rev-parse", "--show-toplevel"))?.trim();
		if (!root) return [];
		const after = await gitSnapshot(pi, start.cwd);
		const files = new Set(after ? changedFiles(start.snapshot, after) : []);
		const counts = new Map<string, [number, number]>();
		if (start.head) {
			// committed during the task: gone from `git status`, but still a change
			for (const f of (await git(root, "diff", "--name-only", "-z", start.head, "HEAD"))?.split("\0").filter(Boolean) ?? []) files.add(path.join(root, f));
			for (const line of (await git(root, "diff", "--numstat", "--no-renames", "-z", start.head))?.split("\0") ?? []) {
				const m = line.match(/^(\d+)\t(\d+)\t(.+)$/s);
				if (m) counts.set(path.join(root, m[3]), [Number(m[1]), Number(m[2])]);
			}
		}
		return [...files].sort().map((file) => {
			let [added, removed] = counts.get(file) ?? [undefined, undefined];
			if (added === undefined && fs.existsSync(file) && fs.statSync(file).isFile()) {
				const text = fs.readFileSync(file, "utf8"); // untracked: every line is new
				[added, removed] = [text ? text.replace(/\n$/, "").split("\n").length : 0, 0];
			}
			return { path: file, added, removed };
		});
	}

	const relative = (cwd: string, file: string) => {
		const rel = path.relative(cwd, file);
		return rel.startsWith("..") ? file : rel;
	};

	/** git's list, with the agent's one-line description per file; described files git does not know stay. */
	function merge(cwd: string, changed: FileRow[], described: { path: string; change: string }[]): FileRow[] {
		const notes = new Map(described.map((d) => [path.resolve(cwd, d.path), d.change]));
		const rows = changed.map((f) => {
			const change = notes.get(f.path);
			notes.delete(f.path);
			return { ...f, path: relative(cwd, f.path), change };
		});
		return [...rows, ...[...notes].map(([file, change]) => ({ path: relative(cwd, file), change }))];
	}

	pi.registerEntryRenderer(TASK_REPORT_TYPE, (entry, { expanded }, theme) => {
		const report = entry.data as TaskReport;
		return {
			render: (width: number) => reportText(report, width - 2, expanded, (c, t) => theme.fg(c, t)).map((l) => truncateToWidth(` ${l}`, width)),
			invalidate() {},
		};
	});
	void loadMermaid(); // reports of earlier sessions are drawn without a task_report call first

	pi.registerTool({
		name: "task_report",
		label: "Task report",
		description:
			"Report a finished (or stopped) task to the user: each item of the definition of done, what changed per file, pictures, what you need from the user and what went wrong. The user sees it after your answer.",
		promptSnippet: "Report goals, changed files, open questions and problems at the end of a task",
		promptGuidelines: [
			"When a task changed files or ran subagents, call task_report before your final answer, also when you stop unfinished. It is what the user reads, so write short plain lines and be exact: an item is `done` only if you checked it, and its note says how. Under `needs` put every decision, approval or action you expect from them; under `problems` what failed, was skipped or surprised you, with the cause. When a picture explains the change better than words (a flow, a structure, before and after), pass a small Mermaid `flowchart TD` as `diagram`; for something richer write a self-contained HTML page under thoughts/reports/ and pass it in `pages`. After the call answer in one or two sentences without repeating the report.",
		],
		parameters: Type.Object({
			goals: Type.Array(
				Type.Object({
					item: Type.Integer({ description: "Number of the definition-of-done item, as task_brief listed it" }),
					status: StringEnum(["done", "partial", "not done"]),
					note: Type.Optional(Type.String({ description: "How it was checked, or what is left" })),
				}),
			),
			files: Type.Array(Type.Object({ path: Type.String(), change: Type.String({ description: "What changed in it, one short line" }) })),
			diagram: Type.Optional(Type.String({ description: "Mermaid source" })),
			pages: Type.Optional(Type.Array(Type.String(), { description: "HTML files you wrote for this report" })),
			needs: Type.Array(Type.String(), { description: "What you expect from the user; [] if nothing" }),
			problems: Type.Array(Type.Object({ what: Type.String(), why: Type.String() }), { description: "What went wrong; [] if nothing" }),
		}),
		renderCall: (_args, theme) => new Text(theme.fg("toolTitle", theme.bold("task_report")), 0, 0),
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const reply = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], details: {}, isError });
			const brief = hooks.brief();
			if (!brief) return reply("There is no task to report on: call task_brief first.", true);
			const given = new Map(params.goals.map((g) => [g.item, g]));
			const unreported = brief.done.map((_, i) => i + 1).filter((n) => !given.has(n));
			const unknown = [...given.keys()].filter((n) => n < 1 || n > brief.done.length);
			if (unreported.length || unknown.length) {
				return reply(`Report every item of the definition of done, 1-${brief.done.length}.${unreported.length ? ` Missing: ${unreported.join(", ")}.` : ""}${unknown.length ? ` No such item: ${unknown.join(", ")}.` : ""}`, true);
			}
			const diagram = params.diagram?.trim() ? unfence(params.diagram) : undefined;
			const render = await loadMermaid();
			if (diagram && render) {
				const art = render(diagram);
				if (!art || art.warnings.length) return reply(`The diagram does not render: ${art?.warnings[0] ?? "unknown diagram type"}. Fix it or leave it out.`, true);
			}
			const pages = (params.pages ?? []).map((p) => path.resolve(ctx.cwd, p));
			const absent = pages.filter((p) => !fs.existsSync(p));
			if (absent.length) return reply(`Page not found: ${absent.join(", ")}. Write it first.`, true);

			const cwd = start?.cwd ?? ctx.cwd;
			pending = {
				goal: brief.goal,
				goals: brief.done.map((text, i) => ({ text, status: given.get(i + 1)!.status as Status, note: given.get(i + 1)!.note })),
				assumed: brief.assumed,
				files: merge(cwd, await changes(), params.files),
				diagram,
				pages,
				needs: params.needs,
				problems: params.problems,
			};
			// Without pi's screen (print mode, RPC clients) nothing draws the entry: the answer carries it.
			if (ctx.mode !== "tui") return reply(`Nothing can draw the report here: give it to the user as your answer.\n${reportText(pending, 100).join("\n")}`);
			return reply("Filed. The user sees it below your answer: answer in one or two sentences and do not repeat it.");
		},
	});

	pi.on("tool_call", async (event) => {
		if (event.toolName === "subagent" || event.toolName === "ralph_loop") delegated = true;
	});

	// The agent is about to stop after doing work without a report: ask once.
	pi.on("agent_before_settle", async (event, ctx) => {
		if (ctx.mode !== "tui" || pending || reminded || !hooks.brief() || hooks.busy?.()) return;
		if (!delegated && !(await changes()).length) return;
		reminded = true;
		return {
			entries: [...event.entries, { type: "custom_message" as const, customType: "task-report-reminder", content: "File task_report for this task before you stop.", display: false }],
			continue: true,
		};
	});

	// Registered after the cost report's handler, so the report is drawn below the costs.
	pi.on("agent_settled", async (event, ctx) => {
		if (ctx.mode !== "tui") return reset();
		if (!pending) {
			// stopped with Esc, or waiting for something: keep the starting point for the next run
			if (event.aborted || hooks.busy?.()) return;
			const changed = last ? await changes() : [];
			if (last && (changed.length || delegated)) {
				const cwd = start!.cwd;
				pending = { goal: last.goal, goals: last.done.map((text) => ({ text, status: "not reported" as const })), assumed: last.assumed, files: merge(cwd, changed, []), pages: [], needs: [], problems: [], missing: true };
			}
		}
		if (pending) pi.appendEntry<TaskReport>(TASK_REPORT_TYPE, pending);
		reset();
	});

	pi.on("session_start", async () => reset());

	return {
		/** task_brief was recorded: remember the project's state, once per reported task. */
		async started(ctx: ExtensionContext) {
			last = hooks.brief();
			if (start) return;
			const head = (await git(ctx.cwd, "rev-parse", "HEAD"))?.trim();
			start = { cwd: ctx.cwd, head, snapshot: await gitSnapshot(pi, ctx.cwd) };
		},
	};
}
