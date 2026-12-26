/**
 * `subagent` / `subagent_continue` tools.
 *
 * A call starts a batch of tasks (one task = one child pi process, see runner.ts)
 * and waits. It returns when every task has finished, OR early as soon as a
 * child asks a question - so the parent model itself can answer it (or escalate
 * it with ask_parent). The batch keeps running in the background; the parent
 * replies with `subagent_continue`, which delivers the answers and waits again.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { getAgentDir, getMarkdownTheme, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { Container, Markdown, Spacer, Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { type AgentDef, canWrite, discoverAgents } from "./agents.ts";
import { loadConfig, type OrchestraConfig } from "./config.ts";
import {
	changedFiles,
	commonAncestor,
	findOverlaps,
	gitSnapshots,
	listProjectFiles,
	matchesAny,
	ownedPattern,
	rebasePatterns,
	relativeInside,
} from "./ownership.ts";
import { recordUsage } from "./costs.ts";
import { isReleaseFile } from "./holdout.ts";
import { ChildAgent, type ChildStatus, PROVIDER_ERROR, setConcurrencyLimit } from "./runner.ts";
import { fmtSeconds, fmtTps } from "./speed.ts";
import { addUsage, capText, emptyUsage, formatDuration, formatUsage, isThinkingLevel, type Mode, childExtensionArgs, oneLine, readIdentity, THINKING_LEVELS, timestampId, type UsageStats, childTools } from "./shared.ts";

const PER_TASK_OUTPUT = 20 * 1024;
const TOTAL_OUTPUT = 80 * 1024;

// ── host hooks (set by index.ts) ─────────────────────────────────────────────

export interface Host {
	/** Mode of this process: inherited from the parent, or from the active rpi flow. */
	mode(ctx: ExtensionContext): Mode;
	/** Active rpi run directory (absolute), if any - subagent outputs are saved there. */
	runDir(ctx: ExtensionContext): string | undefined;
}

// ── model resolution ─────────────────────────────────────────────────────────

export interface Resolved {
	model?: string;
	thinking?: ThinkingLevel;
	note?: string;
	/** The configured model cannot be used and has no fallback: why. The task must not start. */
	problem?: string;
	/** Available fallback models after `model`, in order (orchestra.json "fallbacks"). */
	fallbacks: string[];
}

/** The fallback chain of a model (without the model itself), at most 3 steps, no cycles. */
export function fallbackChain(config: OrchestraConfig, model: string | undefined): string[] {
	const chain: string[] = [];
	let next = model ? config.fallbacks[model] : undefined;
	while (next && chain.length < 3 && next !== model && !chain.includes(next)) {
		chain.push(next);
		next = config.fallbacks[next];
	}
	return chain;
}

/** "provider/model" with the provider swapped by providerOutsideRpi (outside /rpi runs only). */
export function outsideRpiModel(config: OrchestraConfig, model: string | undefined, inRpi: boolean): string | undefined {
	if (inRpi || !model) return model;
	const slash = model.indexOf("/");
	const to = slash > 0 ? config.providerOutsideRpi[model.slice(0, slash)] : undefined;
	return to ? `${to}/${model.slice(slash + 1)}` : model;
}

/**
 * What the user asked for in the chat (the orchestrator passes it as `model` / `thinking`) >
 * the user's role entry in orchestra.json > agent file > user defaults > inherit.
 *
 * `inherit`: the task follows the model and thinking level of the current session (Ralph
 * loops: the model must stay the same in every iteration); only an explicit
 * request from the chat changes that, orchestra.json roles and defaults are not consulted.
 */
export function resolveModel(
	ctx: ExtensionContext,
	config: OrchestraConfig,
	def: AgentDef,
	override: { model?: string; thinking?: string },
	inRpi = false,
	opts: { inherit?: boolean } = {},
): Resolved {
	const role = opts.inherit ? {} : (config.roles[def.name] ?? {});
	const requested = override.model?.trim() || undefined;
	const configured = requested ?? role.model ?? (opts.inherit ? undefined : (def.model ?? config.defaults.model));
	let model = outsideRpiModel(config, configured, inRpi);
	const thinking =
		(isThinkingLevel(override.thinking) ? override.thinking : undefined) ??
		role.thinking ??
		(opts.inherit ? ctx.thinkingLevel : (def.thinking ?? config.defaults.thinking ?? ctx.thinkingLevel));
	let note: string | undefined;
	let problem: string | undefined;
	const isAvailable = (m: string) => {
		const slash = m.indexOf("/");
		const found = slash > 0 ? ctx.modelRegistry.find(m.slice(0, slash), m.slice(slash + 1)) : undefined;
		return !!found && ctx.modelRegistry.getAvailable().some((a) => a.provider === found.provider && a.id === found.id);
	};
	// The chain is configured with in-run model names; look it up before the outside-run swap.
	const chain = [...new Set(fallbackChain(config, configured).map((m) => outsideRpiModel(config, m, inRpi)!))].filter((m) => m !== model && isAvailable(m));
	if (model && !isAvailable(model)) {
		const wanted = model;
		model = chain.shift();
		if (model) note = `model "${wanted}" is not available; used its fallback ${model}`;
		else problem = `model "${wanted}" is not available (no login or key for it, or an unknown name) and has no fallback in orchestra.json`;
	}
	model ??= ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined;
	return { model, thinking, note, problem, fallbacks: chain.filter((m) => m !== model) };
}

// ── child system prompt ──────────────────────────────────────────────────────

export function childPrompt(o: { def: AgentDef; crumb: string; depth: number; mode: Mode; owns?: string[]; delegate: boolean }): string {
	const ownership =
		o.owns === undefined
			? "No ownership restrictions, but change only what your task needs."
			: o.owns.length === 0
				? "READ-ONLY: do not modify any files."
				: `You may modify ONLY: ${o.owns.join(", ")}. Edits elsewhere are blocked. Never change other files through bash either (redirection, sed -i, mv, rm, git checkout/stash/reset). If the task truly needs a change outside these paths, say so in your report (or ask_parent if it blocks you).`;
	return `${o.def.prompt}

<orchestra_protocol>
You are a subagent in a multi-agent run.
- Role: ${o.def.name}. Position: ${o.crumb} (depth ${o.depth}). Mode: ${o.mode === "auto" ? "fully automated - no human is watching" : "a human reviews the results"}.
- Your parent sees ONLY your final message. Write it in the format your role defines. Where that has no place for them, add: each item of your definition of done with ✅ or ❌, one line per changed file, the commands you ran and their results, what you assumed or did not check, and last "Needed from you" and "What went wrong" (each with its cause; "nothing" when empty), because your parent reads the end first. A line the task wants at the very end (a completion marker) stays last. Put long material in a file you own and name the path.
- File ownership: ${ownership}
- Before you change files or delegate, record the goal, reason, definition of done and limits of your task with task_brief. If one is missing and the documents you were given do not clearly settle it, call ask_parent for it first (one question for all gaps).
- Questions: settle small choices yourself. When a decision changes the outcome and the code, task and documents do not answer it, call ask_parent with a precise question, what you found, and the options with your recommendation.
- No answer (or "decide yourself"): take the option that is easiest to reverse and list it under "Assumptions" in your report.
- ${o.delegate ? "You may delegate with the subagent tool. Keep fan-out small; you are responsible for your subagents' results and for answering their questions." : "Do the work yourself; you cannot spawn subagents."}
- Do not start servers or background processes. Keep builds/tests scoped to your change unless told otherwise.
- Do not commit, push, or rewrite git history unless your task explicitly says so.
</orchestra_protocol>`;
}

/** What the agent should do when a model could not do the work. */
const modelChoice = (mode: Mode) =>
	mode === "human"
		? "Tell the user the reason and let them choose how to go on (another model, /login, /orchestra, a different request). Do not switch models yourself."
		: "Nobody is watching: do the work yourself or leave it out, and put the reason in your final report.";

// ── batches ──────────────────────────────────────────────────────────────────

interface TaskInput {
	agent: string;
	task: string;
	name?: string;
	owns?: string[];
	model?: string;
	thinking?: string;
	cwd?: string;
}

interface BatchTask {
	index: number;
	label: string;
	def: AgentDef;
	cwd: string;
	owns?: string[]; // relative to cwd; undefined = unrestricted
	child: ChildAgent;
	note?: string;
}

interface Batch {
	id: string;
	cwd: string;
	startedAt: number;
	tasks: BatchTask[];
	qidByReq: Map<string, string>; // child RPC request id -> question id ("b2.q1")
	taskByQid: Map<string, number>; // question id -> task index
	delivered: Set<string>; // question ids already shown to the model
	snapshot?: Map<string, string>;
	snapshotCwds?: string[];
	outputsDir?: string;
	/** Set inside an /rpi run: the run directory (costs.jsonl, log.md). */
	runDir?: string;
	/** Task indexes whose cost is already in costs.jsonl. */
	costLogged: Set<number>;
}

/** Where reports of subagents outside an /rpi run are saved (one folder per day). */
export const reportsRoot = () => path.join(getAgentDir(), "orchestra", "reports");
const stamp = () => new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").replace(/^(\d{8})(\d{6}).*/, "$1-$2");

/** One saved report: a machine-readable first line, a readable header, the brief, the report. */
function reportMarkdown(batch: Batch, t: BatchTask, v: TaskView, full: string): string {
	const c = t.child;
	const tps = c.speed.average;
	const meta = { label: t.label, role: t.def.name, status: c.status, model: v.model, cost: Number(c.usage.cost.toFixed(4)), durationMs: v.durationMs ?? 0, toolCalls: c.toolCalls, tps: tps === undefined ? undefined : Number(tps.toFixed(1)), batch: batch.id, at: new Date().toISOString() };
	const lines = [
		`<!-- orchestra-report ${JSON.stringify(meta)} -->`,
		`# ${t.label}`,
		"",
		`- **Status:** ${c.status}${c.status !== "completed" && c.error ? ` - ${oneLine(c.error, 400)}` : ""}`,
		`- **Model:** ${v.model ?? "?"} · **Cost:** $${c.usage.cost.toFixed(3)} · **Time:** ${formatDuration(v.durationMs ?? 0)} · **Tool calls:** ${c.toolCalls}${tps !== undefined ? ` · **Speed:** ${fmtTps(tps)} tok/s, first token after ${fmtSeconds(c.speed.averageTtftMs)} on average` : ""}`,
		`- **Batch:** ${batch.id} · **cwd:** ${t.cwd} · **owns:** ${t.owns === undefined ? "unrestricted" : t.owns.length ? t.owns.join(", ") : "nothing (read-only)"}`,
	];
	const notes = [...(t.note ? [t.note] : []), ...c.notes];
	if (notes.length) lines.push(`- **Notes:** ${notes.join("; ")}`);
	if (v.sessionFile) lines.push(`- **Session:** \`${v.sessionFile}\` (replay: \`pi --session <file>\`)`);
	lines.push("", "## Task", "", c.opts.task.trim(), "", "## Report", "", full || "(no final message)", "");
	return lines.join("\n");
}

export interface TaskView {
	label: string;
	status: ChildStatus;
	activity?: string;
	output?: string;
	error?: string;
	usage: UsageStats;
	model?: string;
	owns?: string[];
	toolCalls: number;
	durationMs?: number;
	note?: string;
	sessionFile?: string;
	outputFile?: string;
	/** Average generation speed, tokens/s (undefined until a reply was long enough to measure). */
	tps?: number;
}

export interface BatchDetails {
	batch: string;
	state: "running" | "question" | "done" | "aborted" | "error";
	tasks: TaskView[];
	questions?: { id: string; label: string; question: string }[];
	ownership?: string;
}

const batches = new Map<string, Batch>();
let batchCounter = 0;

/**
 * Writers of every batch, with their lifetime: a new batch must not overlap the owned paths of
 * one still running, and the stray-change check attributes files to any writer whose
 * lifetime overlapped the batch (another batch may legitimately have changed them).
 */
interface WriterRecord {
	batch: string;
	label: string;
	cwd: string;
	owns?: string[];
	from: number;
	to?: number;
}
const writerLog: WriterRecord[] = [];

export function openBatches(): { id: string; running: number; waiting: number }[] {
	return [...batches.values()].map((b) => ({
		id: b.id,
		running: b.tasks.filter((t) => !t.child.finished).length,
		waiting: b.tasks.filter((t) => t.child.status === "waiting").length,
	}));
}

/** Adds what the running subagents have spent since the last call to this session's totals. */
export function collectUsage(pi: Pick<ExtensionAPI, "appendUsage">) {
	for (const batch of batches.values()) for (const t of batch.tasks) recordUsage(pi, t.child.ledger);
}

export function abortAllBatches(reason: string) {
	for (const batch of batches.values()) {
		for (const t of batch.tasks) t.child.abort(reason);
		// the log outlives /new: an aborted writer left open would excuse every later stray change
		for (const w of writerLog) if (w.batch === batch.id) w.to ??= Date.now();
	}
	batches.clear();
}

function view(t: BatchTask, full: boolean): TaskView {
	const c = t.child;
	const output = c.finished ? c.finalText() : undefined;
	return {
		label: t.label,
		status: c.status,
		activity: c.activity,
		output: output ? (full ? capText(output, 100 * 1024) : capText(output, 4 * 1024)) : undefined,
		error: c.error,
		usage: { ...c.usage },
		model: c.model ?? c.opts.model,
		owns: t.owns,
		toolCalls: c.toolCalls,
		durationMs: c.startedAt ? (c.endedAt ?? Date.now()) - c.startedAt : undefined,
		note: [t.note, ...c.notes].filter(Boolean).join("; ") || undefined,
		sessionFile: c.sessionFile,
		tps: c.speed.average,
	};
}

function batchUsage(batch: Batch): UsageStats {
	return batch.tasks.reduce((sum, t) => addUsage(sum, t.child.usage), emptyUsage());
}

/** Stable id of a task's pending question (allocated the first time it is seen). */
function questionId(batch: Batch, t: BatchTask): string | undefined {
	const q = t.child.question;
	if (!q) return undefined;
	let id = batch.qidByReq.get(q.reqId);
	if (!id) {
		id = `${batch.id}.q${batch.qidByReq.size + 1}`;
		batch.qidByReq.set(q.reqId, id);
		batch.taskByQid.set(id, t.index);
	}
	return id;
}

/** Questions the model has not seen yet. */
function undelivered(batch: Batch): { id: string; task: BatchTask }[] {
	const out: { id: string; task: BatchTask }[] = [];
	for (const t of batch.tasks) {
		const id = questionId(batch, t);
		if (id && !batch.delivered.has(id)) out.push({ id, task: t });
	}
	return out;
}

function statusIcon(status: ChildStatus): string {
	return { pending: "…", running: "⏳", waiting: "⏸", completed: "✓", failed: "✗", aborted: "⊘" }[status];
}

function statusLine(batch: Batch): string {
	return batch.tasks
		.map((t) => `${statusIcon(t.child.status)} ${t.index + 1}. ${t.label}${t.child.activity && !t.child.finished ? ` (${oneLine(t.child.activity, 50)})` : ""}`)
		.join("\n");
}

/** Waits until a new question arrives, everything is finished, or the call is aborted. */
function waitForBatch(batch: Batch, signal: AbortSignal | undefined, onTick: () => void): Promise<"done" | "question" | "aborted"> {
	return new Promise((resolve) => {
		const unsubs: Array<() => void> = [];
		let timer: ReturnType<typeof setTimeout> | undefined;
		let finished = false;
		const end = (result: "done" | "question" | "aborted") => {
			if (finished) return;
			finished = true;
			for (const u of unsubs) u();
			if (timer) clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			resolve(result);
		};
		const check = () => {
			if (signal?.aborted) return end("aborted");
			if (undelivered(batch).length) return end("question");
			if (batch.tasks.every((t) => t.child.finished)) return end("done");
			if (!timer) {
				timer = setTimeout(() => {
					timer = undefined;
					onTick();
				}, 200);
			}
		};
		const onAbort = () => end("aborted");
		signal?.addEventListener("abort", onAbort, { once: true });
		for (const t of batch.tasks) unsubs.push(t.child.onChange(check));
		onTick();
		check();
	});
}

// ── result formatting ────────────────────────────────────────────────────────

function questionText(batch: Batch, isTop: boolean, mode: Mode): { text: string; list: BatchDetails["questions"] } {
	const qs = undelivered(batch);
	const list: NonNullable<BatchDetails["questions"]> = [];
	const blocks = qs.map(({ id, task }) => {
		batch.delivered.add(id);
		const q = task.child.question!;
		list.push({ id, label: task.label, question: q.question });
		const parts = [`Question ${id} from task ${task.index + 1} (${task.label}; ${q.from}):`, `  ${q.question}`];
		if (q.context) parts.push(`  Context: ${q.context}`);
		if (q.options?.length) parts.push(`  Options: ${q.options.map((o, i) => `(${i + 1}) ${o}`).join("  ")}`);
		return parts.join("\n");
	});
	const escalate = isTop
		? mode === "human"
			? "If you cannot answer from the task, plan or code, ask the user with ask_parent, then reply."
			: "No human is available (fully-automated mode): decide yourself, prefer the reversible option consistent with the plan, and record the decision."
		: "If you cannot answer from your own task and context, escalate with ask_parent (your parent may know), then reply.";
	return {
		list,
		text: [
			`⏸ Batch ${batch.id}: ${qs.length} subagent question${qs.length > 1 ? "s" : ""} waiting (the other tasks keep running).`,
			"",
			...blocks,
			"",
			`Reply with subagent_continue({ batch: "${batch.id}", answers: [{ id, answer }] }). Answer precisely; the subagent only sees your answer. ${escalate}`,
			"",
			"Status:",
			statusLine(batch),
		].join("\n"),
	};
}

async function finalText(pi: ExtensionAPI, batch: Batch, mode: Mode): Promise<{ text: string; ownership?: string; views: TaskView[] }> {
	const views = batch.tasks.map((t) => view(t, true));
	const done = batch.tasks.filter((t) => t.child.status === "completed").length;
	const sections: string[] = [];
	let budget = TOTAL_OUTPUT;
	for (const t of batch.tasks) {
		const c = t.child;
		const v = views[t.index];
		const full = c.finalText();
		if (batch.outputsDir) {
			try {
				fs.mkdirSync(batch.outputsDir, { recursive: true });
				// Timestamped: batch ids restart at b1 in every pi process (e.g. after /rpi resume).
				const file = path.join(batch.outputsDir, `${stamp()}-${batch.id}-${t.index + 1}-${t.def.name}.md`);
				fs.writeFileSync(file, reportMarkdown(batch, t, v, full), "utf8");
				v.outputFile = file;
			} catch {
				/* best effort */
			}
		}
		const header = `### ${t.index + 1}. ${t.label} - ${statusIcon(c.status)} ${c.status} (${formatDuration(v.durationMs ?? 0)}, ${c.toolCalls} tool calls${c.usage.cost ? `, $${c.usage.cost.toFixed(3)}` : ""}${v.model ? `, ${v.model}` : ""}${v.tps !== undefined ? `, ${fmtTps(v.tps)} tok/s` : ""})`;
		const extra: string[] = [];
		if (t.note) extra.push(`Note: ${t.note}`);
		if (c.notes.length) extra.push(`Note: ${c.notes.join("; ")}`);
		if (c.status !== "completed" && c.error) extra.push(`Error: ${c.error}`);
		const cap = Math.max(2048, Math.min(PER_TASK_OUTPUT, budget));
		const body = full ? capText(full, cap, v.outputFile ? `full report: ${v.outputFile}` : "full report in tool details (Ctrl+O)") : "(no final message)";
		budget -= Buffer.byteLength(body, "utf8");
		sections.push([header, ...extra, ...(v.outputFile ? [`Saved: ${v.outputFile}`] : []), "", body].join("\n"));
	}

	let ownership: string | undefined;
	const now = Date.now();
	const concurrent = writerLog.filter((w) => w.batch !== batch.id && w.from <= now && (w.to ?? now) >= batch.startedAt);
	if (batch.snapshot && batch.snapshotCwds) {
		const after = await gitSnapshots(pi, batch.snapshotCwds);
		if (after) {
			const changed = changedFiles(batch.snapshot, after).filter((f) => !isReleaseFile(f));
			const outside: string[] = [];
			for (const abs of changed) {
				const owned = batch.tasks.some((t) => {
					if (!canWrite(t.def)) return false;
					const rel = relativeInside(t.cwd, abs);
					if (rel === undefined) return false;
					return t.owns ? matchesAny(rel, t.owns) : true; // no owns = unrestricted single writer
				}) || concurrent.some((w) => {
					const rel = relativeInside(w.cwd, abs);
					return rel !== undefined && (w.owns ? matchesAny(rel, w.owns) : true);
				});
				if (!owned) outside.push(relativeInside(batch.cwd, abs) ?? abs);
			}
			ownership = outside.length
				? `⚠ Ownership check: ${outside.length} changed file(s) are outside every task's owned paths: ${outside.slice(0, 15).join(", ")}${outside.length > 15 ? " …" : ""}. A worker may have changed them through bash, or they changed concurrently; inspect with git diff.`
				: `✓ Ownership check: ${changed.length} changed file(s), all inside their owners' paths.`;
		}
	}
	const total = batchUsage(batch);
	const failedTasks = batch.tasks.filter((t) => t.child.status !== "completed");
	const failures = failedTasks.length
		? `⚠ ${failedTasks.length} of ${batch.tasks.length} failed: ${failedTasks.map((t) => `${t.label} (${oneLine(t.child.error ?? t.child.status, 160)})`).join("; ")}. ${failedTasks.some((t) => t.child.modelError || PROVIDER_ERROR.test(t.child.error ?? "")) ? `The model or its provider stopped. ${modelChoice(mode)}` : "Retry them with a better brief."}`
		: "";
	if (failures && batch.runDir) {
		try {
			fs.appendFileSync(path.join(batch.runDir, "log.md"), `- ${new Date().toLocaleString("sv-SE").slice(0, 16)} batch ${batch.id}: ${oneLine(failures, 600)}\n`, "utf8");
		} catch {
			/* best effort */
		}
	}
	const text = [
		`Batch ${batch.id} finished: ${done}/${batch.tasks.length} completed in ${formatDuration(Date.now() - batch.startedAt)}${total.cost ? `, $${total.cost.toFixed(3)}` : ""}.`,
		failures,
		ownership ?? "",
		"",
		sections.join("\n\n---\n\n"),
	]
		.filter((l, i) => l !== "" || i > 1)
		.join("\n");
	return { text, ownership, views };
}

// ── tool registration ────────────────────────────────────────────────────────

const TaskSchema = Type.Object({
	agent: Type.String({ description: "Agent role name" }),
	task: Type.String({
		description:
			"Complete, self-contained brief. The subagent has none of your context: state the goal, why it is wanted, the definition of done and how to verify it, the limits (what NOT to touch), the files/docs to read, and the report you expect. The subagent asks you for whatever is missing.",
	}),
	name: Type.Optional(Type.String({ description: "Short label for progress display, e.g. 'idea 2: event queue'" })),
	owns: Type.Optional(
		Type.Array(Type.String(), {
			description:
				"Paths/globs (relative to cwd) this task may modify. Required for every file-editing task when several tasks run in parallel, and they must not overlap. [] = read-only.",
		}),
	),
	model: Type.Optional(Type.String({ description: "provider/model-id. Set ONLY when the user asked for a specific model in the chat (it then wins over orchestra.json). Otherwise omit: orchestra.json decides" })),
	thinking: Type.Optional(StringEnum(THINKING_LEVELS as [string, ...string[]], { description: "Thinking level. Set ONLY when the user asked for it in the chat (it then wins over orchestra.json); otherwise omit" })),
	cwd: Type.Optional(Type.String({ description: "Working directory (default: current)" })),
});

export function registerSubagentTools(pi: ExtensionAPI, host: Host) {
	const identity = readIdentity();
	const enabled = identity.depth === 0 || identity.delegate;
	const startupAgents = [...discoverAgents(process.cwd(), false).values()];
	const roster = startupAgents.map((a) => `${a.name} (${a.description})`).join(" | ");

	/** Top level inside an /rpi run: one costs.jsonl line per finished task (nested subagents are included in their parent's usage). */
	const logCosts = (batch: Batch, all = false) => {
		if (identity.depth !== 0 || !batch.runDir) return;
		const lines: string[] = [];
		for (const t of batch.tasks) {
			if ((!all && !t.child.finished) || batch.costLogged.has(t.index)) continue;
			batch.costLogged.add(t.index);
			const u = t.child.usage;
			lines.push(JSON.stringify({ at: new Date().toISOString(), batch: batch.id, label: t.label, role: t.def.name, model: t.child.model ?? t.child.opts.model, status: t.child.status, cost: u.cost, input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite }));
		}
		if (!lines.length) return;
		try {
			fs.appendFileSync(path.join(batch.runDir, "costs.jsonl"), `${lines.join("\n")}\n`, "utf8");
		} catch {
			/* best effort */
		}
	};

	const finishCall = async (batch: Batch, outcome: "done" | "question" | "aborted", ctx: ExtensionContext) => {
		collectUsage(pi);
		logCosts(batch);
		if (outcome === "aborted") {
			for (const t of batch.tasks) t.child.abort("parent tool call was aborted");
			logCosts(batch, true); // usage so far of the stopped tasks
			batches.delete(batch.id);
			for (const w of writerLog) if (w.batch === batch.id) w.to ??= Date.now();
			const views = batch.tasks.map((t) => view(t, false));
			return {
				content: [{ type: "text" as const, text: `Batch ${batch.id} aborted. All of its subagents were stopped.\n${statusLine(batch)}` }],
				details: { batch: batch.id, state: "aborted", tasks: views } as BatchDetails,
			};
		}
		if (outcome === "question") {
			const q = questionText(batch, identity.depth === 0, host.mode(ctx));
			return {
				content: [{ type: "text" as const, text: q.text }],
				details: { batch: batch.id, state: "question", tasks: batch.tasks.map((t) => view(t, false)), questions: q.list } as BatchDetails,
			};
		}
		batches.delete(batch.id);
		const final = await finalText(pi, batch, host.mode(ctx));
		for (const w of writerLog) if (w.batch === batch.id) w.to ??= Date.now();
		const failed = batch.tasks.every((t) => t.child.status !== "completed");
		return {
			content: [{ type: "text" as const, text: final.text }],
			details: { batch: batch.id, state: "done", tasks: final.views, ownership: final.ownership } as BatchDetails,
			isError: failed,
		};
	};

	const run = async (batch: Batch, signal: AbortSignal | undefined, onUpdate: any, ctx: ExtensionContext) => {
		let collectedAt = Date.now();
		const outcome = await waitForBatch(batch, signal, () => {
			// Keeps the footer's total live; every few seconds, because each call writes session entries.
			if (Date.now() - collectedAt > 5000) {
				collectUsage(pi);
				collectedAt = Date.now();
			}
			onUpdate?.({
				content: [{ type: "text", text: statusLine(batch) }],
				details: { batch: batch.id, state: "running", tasks: batch.tasks.map((t) => view(t, false)) } as BatchDetails,
			});
		});
		return finishCall(batch, outcome, ctx);
	};

	pi.registerTool({
		name: "subagent",
		label: "Subagent",
		defaultActive: enabled,
		description: [
			"Run one or more subagents (separate pi processes with fresh context) and return their final reports.",
			"Several tasks in one call run in parallel. Parallel file-editing tasks must each declare `owns` (disjoint path lists); edits outside them are blocked and a git check reports stray changes.",
			"If a subagent asks a question, this call returns early with the question; answer with subagent_continue (the batch keeps running).",
			`Roles: ${roster || "see pi/agents"}. Project roles in .pi/agents are also available in trusted projects.`,
		].join(" "),
		promptSnippet: "Delegate context-heavy work (search, analysis, independent edits, test runs) to subagents with fresh context",
		promptGuidelines: [
			"Use subagent when work can run in parallel, needs a fresh view, or would flood your context (broad searches, many files, verbose builds). Do small lookups and single-file edits yourself.",
			"Run several subagent tasks in one call only when they are independent; give each file-editing task a disjoint `owns` list.",
			"After subagent returns questions, answer them with subagent_continue before doing anything else that depends on that batch.",
		],
		parameters: Type.Object({
			tasks: Type.Array(TaskSchema, { minItems: 1, description: "Tasks to run (one = single subagent, several = parallel)" }),
		}),
		renderCall(args, theme) {
			const tasks = (args.tasks ?? []) as TaskInput[];
			let text = theme.fg("toolTitle", theme.bold("subagent ")) + theme.fg("accent", tasks.length > 1 ? `${tasks.length} in parallel` : (tasks[0]?.agent ?? "…"));
			for (const t of tasks.slice(0, 6)) {
				text += `\n  ${theme.fg("accent", t.agent ?? "?")}${theme.fg("dim", ` ${oneLine(t.name ?? t.task ?? "", 70)}`)}${t.owns ? theme.fg("muted", ` [owns ${t.owns.length ? t.owns.join(", ") : "nothing"}]`) : ""}`;
			}
			if (tasks.length > 6) text += `\n  ${theme.fg("muted", `… +${tasks.length - 6} more`)}`;
			return new Text(text, 0, 0);
		},
		renderResult: renderBatchResult,
		async execute(_id, params, signal, onUpdate, ctx) {
			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
			setConcurrencyLimit(config.maxConcurrency);
			const fail = (message: string) => ({
				content: [{ type: "text" as const, text: message }],
				details: { batch: "-", state: "error", tasks: [] } as BatchDetails,
				isError: true,
			});
			if (identity.depth + 1 > config.maxDepth) {
				return fail(`Delegation depth limit reached (maxDepth ${config.maxDepth}). Do this work yourself.`);
			}
			const inputs = params.tasks as TaskInput[];
			if (inputs.length > config.maxParallelTasks) {
				return fail(`Too many tasks (${inputs.length}); the limit is ${config.maxParallelTasks}. Split them into waves.`);
			}
			const agents = discoverAgents(ctx.cwd, ctx.isProjectTrusted());
			const unknown = inputs.filter((t) => !agents.has(t.agent)).map((t) => t.agent);
			if (unknown.length) {
				return fail(`Unknown agent(s): ${[...new Set(unknown)].join(", ")}. Available: ${[...agents.keys()].join(", ")}.`);
			}

			// Ownership rules for parallel writers.
			const counts = new Map<string, number>();
			const labelled = inputs.map((t) => {
				const n = (counts.get(t.agent) ?? 0) + 1;
				counts.set(t.agent, n);
				return { input: t, def: agents.get(t.agent)!, label: `${t.agent}#${n}${t.name ? `: ${oneLine(t.name, 40)}` : ""}` };
			});
			const writers = labelled.filter((t) => canWrite(t.def) && !(t.input.owns && t.input.owns.length === 0));
			// Owned paths are relative to each task's own cwd; compare them on a common base.
			const cwdOf = (t: (typeof labelled)[number]) => (t.input.cwd ? path.resolve(ctx.cwd, t.input.cwd) : ctx.cwd);
			const ownsOf = (t: (typeof labelled)[number]) => t.input.owns?.map((p) => ownedPattern(cwdOf(t), p));
			if (inputs.length > 1) {
				const missing = writers.filter((t) => !t.input.owns);
				if (missing.length) {
					return fail(
						`Parallel file-editing tasks need \`owns\`: ${missing.map((t) => t.label).join(", ")}. Give each one the disjoint list of paths it may modify ([] for read-only), or run them one after another.`,
					);
				}
				const base = writers.length ? commonAncestor(writers.map(cwdOf)) : ctx.cwd;
				const projectFiles = writers.length > 1 ? await listProjectFiles(pi, base) : undefined;
				const conflicts = findOverlaps(
					writers.map((t) => ({ label: t.label, owns: rebasePatterns(base, cwdOf(t), ownsOf(t)!) })),
					projectFiles,
				);
				if (conflicts.length) {
					return fail(`Overlapping ownership - these tasks could edit the same files:\n- ${conflicts.join("\n- ")}\nMake the owned paths disjoint, or put the tasks into consecutive waves.`);
				}
			}
			// ... and against the writers of batches that are still running (e.g. one paused on a question).
			const busy = writerLog.filter((w) => w.to === undefined && batches.get(w.batch)?.tasks.some((t) => t.label === w.label && !t.child.finished));
			if (busy.length && writers.length) {
				const all = [...busy.map((w) => w.cwd), ...writers.map(cwdOf)];
				const base = commonAncestor(all);
				const projectFiles = await listProjectFiles(pi, base);
				const conflicts = busy.flatMap((w) =>
					writers.flatMap((t) =>
						findOverlaps(
							[
								{ label: `${w.label} (running in ${w.batch})`, owns: rebasePatterns(base, w.cwd, w.owns ?? ["**"]) },
								{ label: t.label, owns: rebasePatterns(base, cwdOf(t), ownsOf(t) ?? ["**"]) },
							],
							projectFiles,
						),
					),
				);
				if (conflicts.length) {
					return fail(`Overlapping ownership with a batch that is still running:\n- ${conflicts.join("\n- ")}\nWait for it (subagent_continue), or give this task paths the running one does not own.`);
				}
			}
			if (identity.owns) {
				const outside = labelled.filter((t) =>
					rebasePatterns(ctx.cwd, cwdOf(t), ownsOf(t) ?? []).some(
						(p) => !matchesAny(p.replace(/[*?[{].*$/, "").replace(/\/$/, ""), identity.owns!),
					),
				);
				if (outside.length) {
					return fail(`You may only delegate work inside your own owned paths (${identity.owns.join(", ")}); fix \`owns\` of: ${outside.map((t) => t.label).join(", ")}.`);
				}
			}

			const mode = host.mode(ctx);
			const runDir = identity.runDir ?? host.runDir(ctx);
			const resolvedModels = labelled.map((t) => resolveModel(ctx, config, t.def, t.input, !!runDir));
			const problems = labelled.flatMap((t, i) => (resolvedModels[i].problem ? [`${t.label}: ${resolvedModels[i].problem}`] : []));
			if (problems.length) return fail(`Nothing was started:\n- ${problems.join("\n- ")}\n${modelChoice(mode)}`);
			const id = `b${++batchCounter}`;
			const sessionDir = config.persistSubagentSessions
				? path.join(getAgentDir(), "orchestra", "sessions", runDir ? path.basename(runDir) : timestampId().slice(0, 8))
				: undefined;
			const batch: Batch = {
				id,
				cwd: ctx.cwd,
				startedAt: Date.now(),
				tasks: [],
				qidByReq: new Map(),
				taskByQid: new Map(),
				delivered: new Set(),
				outputsDir: runDir ? path.join(runDir, "agents") : path.join(reportsRoot(), stamp().slice(0, 8)),
				runDir,
				costLogged: new Set(),
			};
			if (writers.length) {
				batch.snapshotCwds = [...new Set(writers.map(cwdOf))];
				batch.snapshot = await gitSnapshots(pi, batch.snapshotCwds);
			}

			for (const [index, t] of labelled.entries()) {
				const resolved = resolvedModels[index];
				const owns = ownsOf(t) ?? identity.owns;
				const delegate = t.def.delegate && identity.depth + 2 <= config.maxDepth;
				const tools = childTools(t.def.tools, delegate);
				const crumb = `${identity.path} > ${t.def.name}#${index + 1}`;
				const child = new ChildAgent({
					label: t.label,
					role: t.def,
					task: t.input.task,
					cwd: cwdOf(t),
					systemPrompt: childPrompt({ def: t.def, crumb, depth: identity.depth + 1, mode, owns, delegate }),
					model: resolved.model,
					thinking: resolved.thinking,
					tools,
					owns,
					mode,
					depth: identity.depth + 1,
					crumb,
					runDir,
					sessionDir,
					approveProject: ctx.isProjectTrusted(),
					delegate,
					taskTimeoutMs: config.taskTimeoutMinutes * 60_000,
					extraArgs: childExtensionArgs(pi),
					fallbackModels: resolved.fallbacks,
				});
				if (canWrite(t.def) && !(owns && owns.length === 0)) writerLog.push({ batch: id, label: t.label, cwd: cwdOf(t), owns, from: Date.now() });
				batch.tasks.push({ index, label: t.label, def: t.def, cwd: cwdOf(t), owns, child, note: resolved.note });
			}
			batches.set(id, batch);
			for (const t of batch.tasks) void t.child.start(signal);
			return run(batch, signal, onUpdate, ctx);
		},
	});

	pi.registerTool({
		name: "subagent_continue",
		label: "Subagent continue",
		defaultActive: enabled,
		description:
			"Answer questions from a running subagent batch and keep waiting for it (returns again on the next question or when all tasks are done). Also use it to re-attach to a batch, or with cancel: true to stop it.",
		promptSnippet: "Answer subagent questions and keep waiting for a running batch",
		parameters: Type.Object({
			batch: Type.String({ description: "Batch id, e.g. b2" }),
			answers: Type.Optional(
				Type.Array(Type.Object({ id: Type.String({ description: "Question id, e.g. b2.q1" }), answer: Type.String() }), {
					description: "Answers to the pending questions",
				}),
			),
			cancel: Type.Optional(Type.Boolean({ description: "Stop every task of this batch" })),
		}),
		renderCall(args, theme) {
			const n = (args.answers ?? []).length;
			return new Text(
				theme.fg("toolTitle", theme.bold("subagent_continue ")) +
					theme.fg("accent", args.batch ?? "?") +
					theme.fg("dim", args.cancel ? " cancel" : n ? ` ${n} answer${n > 1 ? "s" : ""}` : " wait"),
				0,
				0,
			);
		},
		renderResult: renderBatchResult,
		async execute(_id, params, signal, onUpdate, ctx) {
			const batch = batches.get(params.batch);
			if (!batch) {
				const open = openBatches().map((b) => b.id).join(", ") || "none";
				return {
					content: [{ type: "text" as const, text: `No running batch "${params.batch}". Open batches: ${open}.` }],
					details: { batch: params.batch, state: "error", tasks: [] } as BatchDetails,
					isError: true,
				};
			}
			if (params.cancel) {
				for (const t of batch.tasks) t.child.abort("cancelled by parent");
				await Promise.all(batch.tasks.map((t) => t.child.done));
				return finishCall(batch, "done", ctx);
			}
			const problems: string[] = [];
			for (const a of params.answers ?? []) {
				const idx = batch.taskByQid.get(a.id);
				const task = idx === undefined ? undefined : batch.tasks[idx];
				const pending = task?.child.question && batch.qidByReq.get(task.child.question.reqId) === a.id;
				if (!task || !pending) problems.push(`${a.id}: no such pending question`);
				else task.child.answer(a.answer);
			}
			// Questions that are still unanswered are shown again right away: a waiting
			// subagent is blocked until it gets an answer.
			for (const t of batch.tasks) {
				const qid = questionId(batch, t);
				if (qid) batch.delivered.delete(qid);
			}
			const result = await run(batch, signal, onUpdate, ctx);
			if (problems.length) result.content[0].text = `Note: ${problems.join("; ")}\n\n${result.content[0].text}`;
			return result;
		},
	});
}

// ── rendering ────────────────────────────────────────────────────────────────

function renderBatchResult(result: any, options: { expanded: boolean }, theme: any) {
	const d = result.details as BatchDetails | undefined;
	if (!d || !d.tasks?.length) {
		const first = result.content?.[0];
		return new Text(first?.type === "text" ? first.text : "", 0, 0);
	}
	const color = (s: ChildStatus) => (s === "completed" ? "success" : s === "failed" ? "error" : s === "aborted" ? "muted" : "warning");
	const total = d.tasks.reduce((sum, t) => addUsage(sum, t.usage), emptyUsage());
	const head =
		d.state === "question"
			? theme.fg("warning", `⏸ ${d.batch}: waiting for answers`)
			: d.state === "done"
				? theme.fg("success", `✓ ${d.batch}: ${d.tasks.filter((t) => t.status === "completed").length}/${d.tasks.length} completed`)
				: d.state === "aborted"
					? theme.fg("muted", `⊘ ${d.batch}: aborted`)
					: theme.fg("accent", `⏳ ${d.batch}: ${d.tasks.filter((t) => t.status === "completed").length}/${d.tasks.length} done`);

	if (!options.expanded || d.state !== "done") {
		let text = `${head}${total.cost ? theme.fg("dim", `  ${formatUsage(total)}`) : ""}`;
		for (const t of d.tasks) {
			text += `\n${theme.fg(color(t.status), `${statusIcon(t.status)}`)} ${theme.fg("accent", t.label)}${t.durationMs ? theme.fg("dim", ` ${formatDuration(t.durationMs)}`) : ""}${t.tps !== undefined ? theme.fg("dim", ` ${fmtTps(t.tps)} tok/s`) : ""}`;
			if (t.activity && t.status !== "completed") text += theme.fg("muted", `  ${oneLine(t.activity, 70)}`);
			if (t.status === "completed" && t.output) text += theme.fg("dim", `  ${oneLine(t.output, 70)}`);
			if ((t.status === "failed" || t.status === "aborted") && t.error) text += theme.fg("error", `  ${oneLine(t.error, 70)}`);
		}
		for (const q of d.questions ?? []) text += `\n${theme.fg("warning", `? ${q.id} ${q.label}:`)} ${oneLine(q.question, 90)}`;
		if (d.ownership) text += `\n${theme.fg(d.ownership.startsWith("✓") ? "success" : "warning", oneLine(d.ownership, 140))}`;
		if (d.state === "done") text += `\n${theme.fg("muted", "(Ctrl+O to expand reports)")}`;
		return new Text(text, 0, 0);
	}

	const box = new Container();
	box.addChild(new Text(`${head}${theme.fg("dim", `  ${formatUsage(total)}`)}`, 0, 0));
	if (d.ownership) box.addChild(new Text(theme.fg(d.ownership.startsWith("✓") ? "success" : "warning", d.ownership), 0, 0));
	for (const t of d.tasks) {
		box.addChild(new Spacer(1));
		box.addChild(
			new Text(
				`${theme.fg(color(t.status), statusIcon(t.status))} ${theme.fg("toolTitle", theme.bold(t.label))}${theme.fg("dim", `  ${formatUsage(t.usage, t.model)}${t.tps !== undefined ? ` ${fmtTps(t.tps)} tok/s` : ""}`)}`,
				0,
				0,
			),
		);
		if (t.owns) box.addChild(new Text(theme.fg("muted", `owns: ${t.owns.length ? t.owns.join(", ") : "(read-only)"}`), 0, 0));
		if (t.note) box.addChild(new Text(theme.fg("warning", `note: ${t.note}`), 0, 0));
		if (t.error && t.status !== "completed") box.addChild(new Text(theme.fg("error", `error: ${t.error}`), 0, 0));
		if (t.outputFile) box.addChild(new Text(theme.fg("muted", `saved: ${t.outputFile}`), 0, 0));
		if (t.sessionFile) box.addChild(new Text(theme.fg("muted", `session: ${t.sessionFile}`), 0, 0));
		if (t.output) box.addChild(new Markdown(t.output, 0, 0, getMarkdownTheme()));
	}
	return box;
}
