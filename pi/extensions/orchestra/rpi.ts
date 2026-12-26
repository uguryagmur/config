/**
 * rpi-flow: research -> plan -> implement, orchestrated by the main session.
 *
 * The model is the orchestrator; this module is the rail it runs on. It
 *   - enforces the transitions of the flow diagram (see skills/rpi-flow/SKILL.md),
 *   - counts review loops against budgets the orchestrator sets (with a hard ceiling),
 *   - runs the human review gates (or passes them in fully-automated mode),
 *   - keeps all state on disk (<artifacts>/rpi/<run>/state.json) so a flow survives
 *     compaction, crashes and restarts, and shows progress in a widget.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { contextPressure, type Gate, GATES, loadConfig, type OrchestraConfig } from "./config.ts";
import { analyze, formatP } from "../../skills/idea-discovery/scripts/multiple-testing.mjs";
import { SUBAGENT_KIND } from "./costs.ts";
import { checkData, type DataLock, dataChanges, frameAlpha, keyLine, significanceProblems } from "./discovery.ts";
import { holdoutProblems } from "./holdout.ts";
import { type Mode, oneLine, packageRoot, slugify, timestampId, withSkillPaths } from "./shared.ts";

export type Stage =
	| "baseline"
	| "discover"
	| "experiment"
	| "research"
	| "research_review"
	| "idea_check"
	| "plan"
	| "plan_review"
	| "implement"
	| "implement_review"
	| "final_review"
	| "done";

export const STAGES: Stage[] = ["baseline", "discover", "experiment", "research", "research_review", "idea_check", "plan", "plan_review", "implement", "implement_review", "final_review", "done"];
const STAGE_LABEL: Record<Stage, string> = {
	baseline: "baseline",
	discover: "discover",
	experiment: "experiment",
	research: "research",
	research_review: "research review",
	idea_check: "idea check",
	plan: "plan",
	plan_review: "plan review",
	implement: "implement",
	implement_review: "implement review",
	final_review: "final review",
	done: "done",
};

const EDGES: Record<Stage, Stage[]> = {
	baseline: ["discover", "research"], // discover only for size discovery
	discover: ["experiment"],
	experiment: ["discover", "research", "done"], // next round | go: build the chosen idea | no-go
	research: ["research_review"],
	research_review: ["research", "idea_check"],
	idea_check: ["research_review", "research", "plan"], // research = start research again in a new direction
	plan: ["plan_review"],
	plan_review: ["plan", "research", "implement"], // research = the plan showed the research is wrong
	implement: ["implement_review"],
	implement_review: ["implement", "final_review", "plan"], // plan = replan when implementation proves the plan wrong
	final_review: ["research", "plan", "implement", "done"],
	done: [],
};

/** The review stage that owns each loop budget. */
const STAGE_GATE: Partial<Record<Stage, Gate>> = {
	experiment: "discovery",
	research_review: "research_review",
	idea_check: "idea_check",
	plan_review: "plan_review",
	implement_review: "implement_review",
	final_review: "final_review",
};

type GateName = "discovery" | "research" | "plan" | "final";
const GATE_STAGE: Record<GateName, Stage> = { discovery: "experiment", research: "idea_check", plan: "plan_review", final: "final_review" };
const GATE_ORDER: GateName[] = ["discovery", "research", "plan", "final"];

/** Task size, set in the baseline stage; it decides which artifacts research must produce. */
export type TaskSize = "small" | "medium" | "large" | "brownfield" | "discovery";
export const TASK_SIZES: TaskSize[] = ["small", "medium", "large", "brownfield", "discovery"];
/** Starting review budgets per size (the skill's budget table). Never lowered below what is used. */
const SIZE_BUDGETS: Record<TaskSize, Record<Gate, number>> = {
	small: { discovery: 0, research_review: 1, idea_check: 0, plan_review: 1, implement_review: 1, final_review: 1 },
	medium: { discovery: 0, research_review: 2, idea_check: 1, plan_review: 2, implement_review: 2, final_review: 1 },
	large: { discovery: 0, research_review: 3, idea_check: 1, plan_review: 3, implement_review: 3, final_review: 2 },
	brownfield: { discovery: 0, research_review: 4, idea_check: 2, plan_review: 4, implement_review: 3, final_review: 2 },
	discovery: { discovery: 1, research_review: 2, idea_check: 1, plan_review: 2, implement_review: 2, final_review: 1 },
};
/** Stages only discovery runs go through (hidden in the widget otherwise). */
const DISCOVERY_STAGES: Stage[] = ["discover", "experiment"];
const BASELINE_DOC = "research/01-baseline.md";
const IMPACT_DOC = "research/02-impact.md";
const FRAME_DOC = "discovery/frame.md";
const DISCOVER_DOCS = ["discovery/dossier.md", "discovery/ideas.md", "discovery/shortlist.md"];

interface Approval {
	decision: string;
	feedback?: string;
	by: "user" | "auto";
	at: string;
}

export interface RpiState {
	version: 1;
	id: string;
	task: string;
	mode: Mode;
	status: "active" | "done" | "aborted";
	stage: Stage;
	runDir: string;
	cwd: string;
	createdAt: string;
	updatedAt: string;
	budgets: Record<Gate, number>;
	used: Record<Gate, number>;
	phaseReworks: Record<string, number>;
	phases: { name: string; goal: string }[];
	phase: number;
	idea?: { title: string; reasoning: string };
	approvals: Partial<Record<GateName, Approval>>;
	/** Set when the human sends work back; the matching transition does not use a budget. */
	humanRequest?: { gate: GateName; decision: string; feedback?: string; at: string };
	history: { at: string; from: Stage; to: Stage; reason: string; phase?: number }[];
	nudges: number;
	/** Set with rpi_config set_size in the baseline stage. */
	size?: TaskSize;
	/** HEAD when the baseline was taken / when research was handed to review (staleness checks). */
	baseCommit?: string;
	researchCommit?: string;
	/** Discovery runs: locked preregistrations (sha256 per idea id), shared data files, round, chosen idea. */
	discovery?: { round: number; sealed: Record<string, { sha256: string; at: string }>; data?: DataLock; alpha?: number; chosen?: string };
	/** The session's model before /rpi switched it to the orchestrator model; restored when the run ends. */
	restoreModel?: { model: string; thinking?: string };
	/** The orchestrator's own model cost, summed from its session (subagents: costs.jsonl). */
	costs?: { orchestrator: number; models: string[]; checkpoint: number };
	/** Intentional compaction of the orchestrator's context (see index.ts). */
	context?: {
		nudged?: boolean;
		requested?: boolean;
		compactions: number;
		/** Set at compaction; the next usage reading tells whether it got under the threshold. */
		afterCompact?: boolean;
		/** Compaction could not get the context under the threshold: stop enforcing for this run. */
		disabled?: boolean;
	};
}

export const RPI_TOOLS = ["rpi_status", "rpi_transition", "rpi_gate", "rpi_config", "rpi_record", "rpi_compact"];

const now = () => new Date().toISOString();

// ── persistence ──────────────────────────────────────────────────────────────

export function rpiRoot(cwd: string, config: OrchestraConfig): string {
	return path.resolve(cwd, config.artifactsDir, "rpi");
}

export function saveState(state: RpiState) {
	state.updatedAt = now();
	fs.mkdirSync(state.runDir, { recursive: true });
	// Write + rename: a crash mid-write must not leave a truncated state.json (the run would vanish).
	const file = path.join(state.runDir, "state.json");
	fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(state, null, 2)}\n`, "utf8");
	fs.renameSync(`${file}.tmp`, file);
}

export function loadState(runDir: string): RpiState | undefined {
	try {
		const state = JSON.parse(fs.readFileSync(path.join(runDir, "state.json"), "utf8")) as RpiState;
		if (state?.version !== 1 || !STAGES.includes(state.stage)) return undefined;
		// Runs started before a gate existed (e.g. discovery) get it with 0 used / 0 budget.
		for (const gate of GATES) {
			state.used[gate] ??= 0;
			state.budgets[gate] ??= 0;
		}
		return state;
	} catch {
		return undefined;
	}
}

function log(state: RpiState, line: string) {
	const stamp = new Date().toLocaleString("sv-SE").slice(0, 16);
	fs.appendFileSync(path.join(state.runDir, "log.md"), `- ${stamp} ${line}\n`, "utf8");
}

export function createRun(cwd: string, config: OrchestraConfig, task: string, mode: Mode): RpiState {
	const base = `${timestampId()}-${slugify(task, 32)}`;
	let id = base;
	for (let n = 2; fs.existsSync(path.join(rpiRoot(cwd, config), id)); n++) id = `${base}-${n}`;
	const runDir = path.join(rpiRoot(cwd, config), id);
	for (const sub of ["research", "reviews", "agents"]) fs.mkdirSync(path.join(runDir, sub), { recursive: true });
	const state: RpiState = {
		version: 1,
		id,
		task,
		mode,
		status: "active",
		stage: "baseline",
		runDir,
		cwd,
		createdAt: now(),
		updatedAt: now(),
		budgets: Object.fromEntries(GATES.map((g) => [g, 0])) as Record<Gate, number>, // set_size fills them
		used: Object.fromEntries(GATES.map((g) => [g, 0])) as Record<Gate, number>,
		phaseReworks: {},
		phases: [],
		phase: 0,
		approvals: {},
		history: [],
		nudges: 0,
	};
	fs.writeFileSync(path.join(runDir, "task.md"), `# Task\n\n${task}\n\n- Run: ${id}\n- Mode: ${mode}\n- Started: ${state.createdAt}\n`, "utf8");
	fs.writeFileSync(path.join(runDir, "log.md"), `# RPI flow log: ${id}\n\n`, "utf8");
	fs.writeFileSync(path.join(runDir, "decisions.md"), `# Decisions, assumptions and risks: ${id}\n\n`, "utf8");
	saveState(state);
	log(state, `started in **${mode}** mode`);
	return state;
}

export function listRuns(cwd: string, config: OrchestraConfig): RpiState[] {
	const root = rpiRoot(cwd, config);
	let dirs: string[] = [];
	try {
		dirs = fs.readdirSync(root);
	} catch {
		return [];
	}
	return dirs
		.map((d) => loadState(path.join(root, d)))
		.filter((s): s is RpiState => !!s)
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// ── git: commits and stale research ──────────────────────────────────────────

async function git(pi: ExtensionAPI, cwd: string, args: string[]): Promise<string | undefined> {
	try {
		const res = await pi.exec("git", args, { cwd, timeout: 15_000 });
		return res.code === 0 ? res.stdout : undefined;
	} catch {
		return undefined;
	}
}

export async function gitHead(pi: ExtensionAPI, cwd: string): Promise<string | undefined> {
	return (await git(pi, cwd, ["rev-parse", "HEAD"]))?.trim() || undefined;
}

/** Paths the run's research, decision and plan documents cite (`path` or `path:12-40`). */
function citedPaths(state: RpiState): Set<string> {
	const files: string[] = [];
	const add = (f: string) => fs.existsSync(f) && files.push(f);
	try {
		for (const f of fs.readdirSync(path.join(state.runDir, "research"))) if (f.endsWith(".md")) add(path.join(state.runDir, "research", f));
	} catch {}
	add(path.join(state.runDir, "decision.md"));
	add(path.join(state.runDir, "plan.md"));
	const cited = new Set<string>();
	for (const f of files) {
		const text = fs.readFileSync(f, "utf8");
		for (const m of text.matchAll(/`([^`\s]+?\.[A-Za-z0-9_+-]+|[^`\s]+\/)(?::\d+(?:-\d+)?)?`/g)) {
			const p = m[1].replace(/^\.\//, "").replace(/\/$/, "");
			if (!p.includes("://") && !p.startsWith("-")) cited.add(p);
		}
	}
	return cited;
}

/**
 * Has the code the research describes changed since it was written? Looks at commits after
 * the research commit that are not this run's own phase commits (`rpi <id>: ...`), and
 * reports changed files the run's documents cite. Undefined = nothing to report.
 */
export async function staleResearch(pi: ExtensionAPI, state: RpiState): Promise<string | undefined> {
	const since = state.researchCommit ?? state.baseCommit;
	if (!since) return undefined;
	if ((await git(pi, state.cwd, ["cat-file", "-e", `${since}^{commit}`])) === undefined) {
		if ((await git(pi, state.cwd, ["rev-parse", "--git-dir"])) === undefined) return undefined;
		return `⚠ Stale-research check: commit ${since.slice(0, 10)} (when research was done) no longer exists - history was rewritten. Re-verify the research's key claims before relying on them.`;
	}
	const log = await git(pi, state.cwd, ["log", "--format=%H%x09%s", `${since}..HEAD`]);
	if (!log?.trim()) return undefined;
	const foreign = log
		.trim()
		.split("\n")
		.map((l) => l.split("\t"))
		.filter(([, subject]) => !subject?.startsWith(`rpi ${state.id}:`));
	if (!foreign.length) return undefined;
	const changed = new Set<string>();
	for (const [hash] of foreign.slice(0, 200)) {
		const files = await git(pi, state.cwd, ["diff-tree", "--no-commit-id", "--name-only", "-r", hash]);
		for (const f of files?.split("\n") ?? []) if (f.trim()) changed.add(f.trim());
	}
	const prefix = ((await git(pi, state.cwd, ["rev-parse", "--show-prefix"])) ?? "").trim();
	const cited = [...citedPaths(state)];
	const hits = [...changed].filter((f) => cited.some((c) => f === c || f === prefix + c || f.startsWith(`${c}/`) || f.startsWith(`${prefix}${c}/`)));
	const head = `${foreign.length} commit(s) not from this run landed since the research (${since.slice(0, 10)}), changing ${changed.size} file(s)`;
	if (!hits.length) return `ℹ Stale-research check: ${head}; none of them is cited by the research, decision or plan.`;
	return `⚠ Stale-research check: ${head}. Cited by this run's documents: ${hits.slice(0, 15).join(", ")}${hits.length > 15 ? " …" : ""}.\nBefore relying on claims about these files, have a scout re-check them (git diff ${since.slice(0, 10)}..HEAD -- <path>) and update the research/plan; rpi_record what changed.`;
}

// ── discovery: locked preregistrations, results, audits, decision ──────────────

const sha256 = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
/** Problems that keep a discovery run from leaving the experiment stage (empty = fine). */
export function discoveryProblems(state: RpiState): string[] {
	const dir = path.join(state.runDir, "discovery");
	const sealed = state.discovery?.sealed ?? {};
	const problems: string[] = [];
	for (const [id, lock] of Object.entries(sealed)) {
		const f = path.join(dir, `prereg-${id}.md`);
		if (!fs.existsSync(f)) problems.push(`prereg-${id}.md is locked but missing`);
		else if (sha256(f) !== lock.sha256) problems.push(`prereg-${id}.md changed after it was locked - kill criteria cannot move; restore it (git / your notes) or kill the idea and preregister a new version (${id}v2)`);
	}
	let files: string[] = [];
	try {
		files = fs.readdirSync(dir);
	} catch {}
	for (const f of files) {
		const m = f.match(/^results-(.+)\.md$/);
		if (!m) continue;
		const id = m[1];
		if (!sealed[id]) problems.push(`results-${id}.md has no locked preregistration (rpi_config preregister must come before the experiment)`);
		const verdict = keyLine(path.join(dir, f), "Verdict");
		if (verdict !== "pass" && verdict !== "kill") problems.push(`results-${id}.md has no "Verdict: pass" / "Verdict: kill" line`);
		problems.push(...holdoutProblems(dir, id, verdict));
		if (verdict === "pass") {
			const audit = keyLine(path.join(dir, `audit-${id}.md`), "Audit");
			if (audit !== "clean" && audit !== "flawed") problems.push(`${id} passed but audit-${id}.md (with "Audit: clean|flawed") is missing - every pass is audited`);
		}
	}
	return [...problems, ...analyze(dir).problems];
}

/** The decision.md verdict: go (with the chosen id) or no-go; problems when go is not backed by evidence. */
function discoveryDecision(state: RpiState): { decision?: "go" | "no-go"; chosen?: string; problems: string[] } {
	const dir = path.join(state.runDir, "discovery");
	const file = path.join(dir, "decision.md");
	const raw = keyLine(file, "Decision");
	const decision = raw === "go" ? "go" : raw === "no-go" ? "no-go" : undefined;
	if (!decision) return { problems: [`discovery/decision.md needs a "Decision: go" or "Decision: no-go" line (strategist, decide step)`] };
	if (decision === "no-go") return { decision, problems: [] };
	const text = fs.readFileSync(file, "utf8");
	const chosen = text.match(/^\**Chosen\**:[\s*]*([\w.-]+)/im)?.[1];
	if (!chosen) return { decision, problems: ['"Decision: go" needs a "Chosen: <idea id>" line'] };
	const problems: string[] = [];
	if (keyLine(path.join(dir, `results-${chosen}.md`), "Verdict") !== "pass") problems.push(`the chosen idea ${chosen} has no results-${chosen}.md with "Verdict: pass"`);
	if (keyLine(path.join(dir, `audit-${chosen}.md`), "Audit") !== "clean") problems.push(`the chosen idea ${chosen} needs audit-${chosen}.md with "Audit: clean"`);
	const red = keyLine(path.join(dir, `redteam-${chosen}.md`), "Red team");
	if (!red) problems.push(`the chosen idea ${chosen} needs redteam-${chosen}.md with a "Red team: survives|weakened|fatal" line`);
	else if (red === "fatal") problems.push(`the red team found ${chosen} fatal; choose another finalist, run another round, or decide no-go`);
	problems.push(...significanceProblems(dir, chosen, state.discovery?.alpha ?? frameAlpha(dir)));
	return { decision, chosen, problems };
}

// ── costs: who spent what ───────────────────────────────────────────────────────

/**
 * Add the orchestrator's model usage since the last checkpoint (assistant messages and usage
 * entries of the current session branch). Works across sessions: after /rpi resume the new
 * session's messages are newer than the checkpoint. Subagent costs are not in these messages.
 */
export function trackOrchestratorCost(state: RpiState, ctx: ExtensionContext) {
	const c = (state.costs ??= { orchestrator: 0, models: [], checkpoint: Date.parse(state.createdAt) || 0 });
	let latest = c.checkpoint;
	let entries: any[] = [];
	try {
		entries = ctx.sessionManager.getBranch() as any[];
	} catch {
		return;
	}
	for (const e of entries) {
		const msg = e?.type === "message" && e.message?.role === "assistant" ? e.message : undefined;
		// Subagents are "usage" entries of their own kind (costs.ts); costs.jsonl already has them.
		const usage = msg?.usage ?? (e?.type === "usage" && e.kind !== SUBAGENT_KIND ? e.usage : undefined);
		if (!usage) continue;
		const at = msg ? Number(msg.timestamp) : Date.parse(e.timestamp);
		if (!(at > c.checkpoint)) continue;
		c.orchestrator += usage.cost?.total ?? 0;
		const model = msg ? `${msg.provider}/${msg.model}` : e.provider && e.model ? `${e.provider}/${e.model}` : undefined;
		if (model && !c.models.includes(model)) c.models.push(model);
		latest = Math.max(latest, at);
	}
	c.checkpoint = latest;
}

interface CostRow {
	who: string;
	models: Set<string>;
	tasks: number;
	failed: number;
	cost: number;
}

/** Cost per role (from costs.jsonl) plus the orchestrator, most expensive first. */
export function costRows(state: RpiState): { rows: CostRow[]; total: number } {
	const byRole = new Map<string, CostRow>();
	try {
		for (const line of fs.readFileSync(path.join(state.runDir, "costs.jsonl"), "utf8").split("\n")) {
			if (!line.trim()) continue;
			let r: any;
			try {
				r = JSON.parse(line);
			} catch {
				continue;
			}
			const row = byRole.get(r.role) ?? { who: String(r.role), models: new Set<string>(), tasks: 0, failed: 0, cost: 0 };
			row.tasks += 1;
			if (r.status !== "completed") row.failed += 1;
			row.cost += Number(r.cost) || 0;
			if (r.model) row.models.add(String(r.model));
			byRole.set(r.role, row);
		}
	} catch {}
	const rows = [...byRole.values()];
	if (state.costs) rows.push({ who: "orchestrator (main session)", models: new Set(state.costs.models), tasks: 0, failed: 0, cost: state.costs.orchestrator });
	rows.sort((a, b) => b.cost - a.cost);
	return { rows, total: rows.reduce((s, r) => s + r.cost, 0) };
}

export function costTable(state: RpiState): string {
	const { rows, total } = costRows(state);
	if (!rows.length) return "No costs recorded yet.";
	const pct = (x: number) => (total > 0 ? `${Math.round((100 * x) / total)}%` : "-");
	return [
		"| Who | Model(s) | Tasks | Cost | Share |",
		"|---|---|---|---|---|",
		...rows.map((r) => `| ${r.who} | ${[...r.models].join(", ") || "-"} | ${r.tasks ? `${r.tasks}${r.failed ? ` (${r.failed} failed)` : ""}` : "-"} | $${r.cost.toFixed(3)} | ${pct(r.cost)} |`),
		`| **total** | | ${rows.reduce((s, r) => s + r.tasks, 0)} | **$${total.toFixed(3)}** | |`,
	].join("\n");
}

function costLine(state: RpiState): string | undefined {
	const { rows, total } = costRows(state);
	if (!rows.length) return undefined;
	return `Cost so far: $${total.toFixed(2)} (${rows.slice(0, 3).map((r) => `${r.who.replace(" (main session)", "")} $${r.cost.toFixed(2)}`).join(", ")}${rows.length > 3 ? ", ..." : ""}) - /rpi cost for the table`;
}

// ── stage cards (skills/rpi-flow/references/stages.md) ───────────────────────

function stageCard(stage: Stage): string {
	try {
		const text = fs.readFileSync(path.join(packageRoot(), "skills", "rpi-flow", "references", "stages.md"), "utf8");
		const match = text.split(/^## /m).find((section) => section.startsWith(`${stage}\n`) || section.startsWith(`${stage} `));
		return match ? `## ${withSkillPaths(match.trim())}` : `(no stage card for ${stage})`;
	} catch {
		return "(stage cards not found: skills/rpi-flow/references/stages.md)";
	}
}

// ── summaries ────────────────────────────────────────────────────────────────

function loopGate(from: Stage, to: Stage, verdict?: string): Gate | undefined {
	if (from === "experiment" && to === "discover") return "discovery";
	if (from === "research_review" && to === "research") return "research_review";
	if (from === "idea_check" && (to === "research_review" || to === "research")) return "idea_check";
	if (from === "plan_review" && to === "research") return "plan_review";
	if (from === "plan_review" && to === "plan") return "plan_review";
	if (from === "implement_review" && to === "implement" && verdict !== "pass") return "implement_review";
	if (from === "implement_review" && to === "plan") return "plan_review";
	if (from === "final_review" && to !== "done") return "final_review";
	return undefined;
}

function used(state: RpiState, gate: Gate): number {
	return gate === "implement_review" ? (state.phaseReworks[String(state.phase)] ?? 0) : state.used[gate];
}

function budgetsLine(state: RpiState): string {
	return GATES.map((g) => `${g} ${used(state, g)}/${state.budgets[g]}${g === "implement_review" ? " (per phase)" : ""}`).join(", ");
}

export function summary(state: RpiState): string {
	const rel = path.relative(state.cwd, state.runDir) || state.runDir;
	const lines = [
		`RPI run ${state.id} - ${state.status}, ${state.mode} mode, stage: ${state.stage}${state.phase ? ` (phase ${state.phase}/${state.phases.length})` : ""}`,
		`Run dir: ${rel}  (task.md, state.json, log.md, decisions.md, research/, plan.md, reviews/, agents/)`,
		`Task: ${oneLine(state.task, 300)}`,
	];
	if (state.size) lines.push(`Task size: ${state.size}`);
	if (state.discovery) {
		const sealed = Object.keys(state.discovery.sealed);
		const tests = analyze(path.join(state.runDir, "discovery"));
		const best = tests.ideas.filter((i) => i.corrected !== undefined).sort((a, b) => a.corrected! - b.corrected!)[0];
		if (tests.ideas.length) lines.push(`Tests so far: ${tests.ideas.length} ideas, ${tests.variants} variants${best ? `; best corrected p: ${formatP(best.corrected)} (${best.id})` : ""}`);
		lines.push(`Discovery: round ${state.discovery.round}; locked preregistrations: ${sealed.length ? sealed.join(", ") : "none"}${state.discovery.chosen ? `; chosen: ${state.discovery.chosen}` : ""}`);
	}
	if (state.idea) lines.push(`Chosen idea: ${state.idea.title}`);
	if (state.phases.length) lines.push(`Phases: ${state.phases.map((p, i) => `${i + 1}. ${p.name}${i + 1 < state.phase || state.stage === "final_review" || state.stage === "done" ? " ✓" : i + 1 === state.phase ? " ●" : ""}`).join("  ")}`);
	lines.push(`Review budgets used: ${budgetsLine(state)}`);
	const approvals = (Object.keys(state.approvals) as GateName[]).map((g) => `${g}: ${state.approvals[g]!.decision} (${state.approvals[g]!.by})`);
	if (approvals.length) lines.push(`Gates passed: ${approvals.join(", ")}`);
	const cost = costLine(state);
	if (cost) lines.push(cost);
	if (state.humanRequest) lines.push(`Pending human request: ${state.humanRequest.decision}${state.humanRequest.feedback ? ` - "${oneLine(state.humanRequest.feedback, 200)}"` : ""}`);
	return lines.join("\n");
}

function nextMoves(state: RpiState): string {
	const moves = EDGES[state.stage].map((to) => {
		const gate = loopGate(state.stage, to);
		const notes: string[] = [];
		if (gate) notes.push(`review loop, ${used(state, gate)}/${state.budgets[gate]} used`);
		if (state.stage === "baseline" && to === "discover") notes.push(`only for size discovery; needs ${FRAME_DOC} with "## Test protocol" and "## Kill criteria"`);
		if (state.stage === "discover" && to === "experiment") notes.push(`needs ${DISCOVER_DOCS.join(", ")}`);
		if (state.stage === "experiment") {
			const lock = "audited discovery/data/ before the first lock; every results file preregistered (rpi_config preregister) and unchanged locks; audits for passes";
			if (to === "discover") notes.push(`next round: ${lock}; discovery/graveyard.md`);
			if (to === "research") notes.push(`go: ${lock}; decision.md "Decision: go" + "Chosen: <id>" with a pass, a clean audit, a non-fatal red team and "Corrected p:" below alpha${state.mode === "human" ? "; rpi_gate discovery approved" : ""}`);
			if (to === "done") notes.push(`no-go: ${lock}; decision.md "Decision: no-go"${state.mode === "human" ? "; rpi_gate discovery approved" : ""}`);
		}
		if (state.stage === "baseline" && to === "research" && state.size === "discovery") notes.push("not for discovery tasks: go to discover");
		else if (state.stage === "baseline" && to === "research") notes.push(`needs rpi_config set_size${state.size && state.size !== "small" ? ` + ${BASELINE_DOC}` : " (+ the baseline document unless small)"}`);
		if (state.stage === "research" && to === "research_review" && (state.size === "large" || state.size === "brownfield")) notes.push(`needs ${IMPACT_DOC}`);
		if (state.stage === "research_review" && to === "idea_check") notes.push("needs idea_title + idea_reasoning");
		if (state.stage === "idea_check" && to === "plan" && state.mode === "human") notes.push("needs rpi_gate research approved");
		if ((state.stage === "idea_check" || state.stage === "plan_review") && to === "research") notes.push("start research again (a wrong mental model): the chosen idea and the plan's approval are dropped");
		if (state.stage === "plan_review" && to === "implement") notes.push(`needs phases (rpi_config set_phases)${state.mode === "human" ? " + rpi_gate plan approved" : ""}`);
		if (state.stage === "implement_review" && to === "implement") notes.push('verdict "changes" = rework this phase, "pass" = next phase');
		if (state.stage === "implement_review" && to === "final_review") notes.push('verdict "pass" on the last phase');
		if (state.stage === "implement_review" && to === "plan") notes.push("replan: only when implementation proved the plan wrong");
		if (state.stage === "final_review" && to === "done") notes.push(state.mode === "human" ? "needs rpi_gate final accepted" : "reason = acceptance summary");
		return `${to}${notes.length ? ` (${notes.join("; ")})` : ""}`;
	});
	return moves.length ? `Next allowed: ${moves.join(" | ")}` : "The flow is finished.";
}

// ── widget ───────────────────────────────────────────────────────────────────

export function renderWidget(ctx: ExtensionContext, state: RpiState | undefined, extra: string[]) {
	if (!ctx.hasUI) return;
	if (!state && !extra.length) {
		ctx.ui.setWidget("orchestra", undefined);
		return;
	}
	ctx.ui.setWidget("orchestra", (_tui, theme) => {
		const lines: string[] = [];
		if (state) {
			const shown = STAGES.filter((s) => state.size === "discovery" || !DISCOVERY_STAGES.includes(s) || s === state.stage);
			const current = shown.indexOf(state.stage);
			const parts = shown.map((stage, i) => {
				let label = STAGE_LABEL[stage];
				if (stage === "implement" && state.phases.length) label += ` ${Math.max(state.phase, 0)}/${state.phases.length}`;
				const gate = STAGE_GATE[stage];
				if (i === current && gate) label += ` (${used(state, gate)}/${state.budgets[gate]})`;
				if (state.status !== "active") return theme.fg("dim", label);
				if (i < current) return theme.fg("success", `${label} ✓`);
				if (i === current) return theme.bold(theme.fg("accent", `● ${label}`));
				return theme.fg("dim", label);
			});
			const head =
				theme.fg(state.mode === "auto" ? "warning" : "accent", ` RPI ${state.mode === "auto" ? "AUTO" : "HUMAN"} `) +
				theme.fg("muted", ` ${state.id}${state.status !== "active" ? ` (${state.status})` : ""}`);
			lines.push(head, ` ${parts.join(theme.fg("dim", " › "))}`);
		}
		for (const e of extra) lines.push(theme.fg("warning", ` ${e}`));
		return new Text(lines.join("\n"), 0, 0);
	});
}

// ── tools & command ──────────────────────────────────────────────────────────

export interface RpiHost {
	get(): RpiState | undefined;
	set(state: RpiState | undefined, ctx: ExtensionContext): void;
	refresh(ctx: ExtensionContext): void;
}

const text = (t: string, details: Record<string, unknown> = {}, isError = false) => ({
	content: [{ type: "text" as const, text: t }],
	details,
	isError,
});

export function registerRpi(pi: ExtensionAPI, host: RpiHost) {
	const requireRun = () => {
		const state = host.get();
		if (!state || state.status !== "active") return undefined;
		return state;
	};
	const noRun = () => text("No active RPI flow. The user starts one with /rpi <task> (or /rpi resume).", {}, true);
	const progressed = (state: RpiState, ctx: ExtensionContext) => {
		state.nudges = 0;
		trackOrchestratorCost(state, ctx);
		saveState(state);
		host.refresh(ctx);
	};

	pi.registerTool({
		name: "rpi_status",
		label: "RPI status",
		defaultActive: false,
		description: "Show the active RPI flow: stage, phase, budgets, gates, artifacts, the instructions for the current stage, and the allowed next transitions.",
		promptSnippet: "Show the RPI flow state and the instructions for the current stage",
		parameters: Type.Object({}),
		async execute(_id, _params, _signal, _onUpdate, ctx) {
			const state = requireRun();
			if (!state) return noRun();
			trackOrchestratorCost(state, ctx);
			saveState(state);
			const stale = await staleResearch(pi, state);
			return text(`${summary(state)}${stale ? `\n\n${stale}` : ""}\n\n${stageCard(state.stage)}\n\n${nextMoves(state)}`, { stage: state.stage });
		},
	});

	pi.registerTool({
		name: "rpi_transition",
		label: "RPI transition",
		defaultActive: false,
		description:
			"Move the RPI flow to its next stage. Only the edges of the flow diagram are allowed; review loops consume budget. Returns the instructions for the new stage.",
		promptSnippet: "Move the RPI flow to the next stage (validated against the flow diagram and budgets)",
		promptGuidelines: [
			"Call rpi_transition only after the current stage's exit criteria are met and its artifact is written; give a concrete reason.",
		],
		parameters: Type.Object({
			to: StringEnum(STAGES as [string, ...string[]], { description: "Target stage" }),
			reason: Type.String({ description: "Why: review verdict, what changed, acceptance summary for done" }),
			verdict: Type.Optional(StringEnum(["pass", "changes"], { description: "For implement_review -> implement: pass = next phase, changes = rework" })),
			idea_title: Type.Optional(Type.String({ description: "research_review -> idea_check: the chosen idea" })),
			idea_reasoning: Type.Optional(Type.String({ description: "research_review -> idea_check: why it beats the alternatives" })),
			phase: Type.Optional(Type.Number({ description: "final_review -> implement: phase to rework (default: last)" })),
		}),
		renderCall(args, theme) {
			return new Text(theme.fg("toolTitle", theme.bold("rpi ")) + theme.fg("accent", `→ ${args.to}`) + theme.fg("dim", ` ${oneLine(args.reason ?? "", 80)}`), 0, 0);
		},
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const state = requireRun();
			if (!state) return noRun();
			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
			const from = state.stage;
			const to = params.to as Stage;
			const refuse = (why: string) => text(`✗ Cannot go ${from} → ${to}: ${why}\n\n${nextMoves(state)}`, { refused: true }, true);

			if (!EDGES[from].includes(to)) return refuse("not an edge of the flow diagram.");
			// Intentional compaction is a rail too: stage boundaries are where everything is on disk.
			const pressure = contextPressure(ctx.getContextUsage(), config);
			if (state.context?.nudged && !state.context.disabled && pressure?.over) {
				return refuse(
					`the orchestrator's context is at ${pressure.describe}. Compact first: call rpi_compact with your handoff notes, then end your turn. You continue automatically and make this transition after the compaction.`,
				);
			}
			const human = state.humanRequest;
			const humanDriven =
				!!human &&
				((human.decision === "revise" && to !== "done" && STAGES.indexOf(to) < STAGES.indexOf(from)) ||
					(human.decision === "back:research" && to === "research") ||
					(human.decision === "back:plan" && to === "plan") ||
					(human.decision === "back:implement" && to === "implement"));
			// The user asked for changes at this stage's gate: going forward would ignore them.
			const forward = to === "done" || STAGES.indexOf(to) > STAGES.indexOf(from);
			if (human && !humanDriven && forward && GATE_STAGE[human.gate] === from) {
				return refuse(`at the ${human.gate} gate the user asked for "${human.decision}"${human.feedback ? ` ("${oneLine(human.feedback, 200)}")` : ""}. Go back accordingly (free), or call rpi_gate again for a new decision.`);
			}

			// Guards
			const notes: string[] = [];
			const has = (rel: string) => {
				try {
					return fs.statSync(path.join(state.runDir, rel)).size > 200;
				} catch {
					return false;
				}
			};
			if (from === "baseline" && to === "discover") {
				if (state.size !== "discovery") return refuse("discover is for task size discovery (rpi_config set_size discovery, with a reason); code tasks go to research.");
				const frame = path.join(state.runDir, FRAME_DOC);
				const body = has(FRAME_DOC) ? fs.readFileSync(frame, "utf8") : "";
				if (!/^##\s+Test protocol/im.test(body) || !/^##\s+Kill criteria/im.test(body)) {
					return refuse(`write ${FRAME_DOC} first (strategist; template skills/idea-discovery/references/templates.md) - it needs "## Test protocol" and "## Kill criteria" sections: every experiment is judged by them.`);
				}
				state.baseCommit = await gitHead(pi, state.cwd);
				state.discovery ??= { round: 1, sealed: {} };
			}
			if (from === "discover" && to === "experiment") {
				const missing = DISCOVER_DOCS.filter((d) => !has(d));
				if (missing.length) return refuse(`write ${missing.join(", ")} first (gather -> breadth -> depth -> screen).`);
			}
			if (from === "experiment") {
				const problems = [...discoveryProblems(state), ...(await dataChanges(path.join(state.runDir, "discovery"), state.discovery?.data))];
				if (to === "discover" && !has("discovery/graveyard.md")) problems.push("record the killed ideas and why in discovery/graveyard.md (the next round starts from it)");
				if (to === "research" || to === "done") {
					const d = discoveryDecision(state);
					problems.push(...d.problems);
					if (d.decision && to === "research" && d.decision !== "go") problems.push('decision.md says no-go: finish with "done", or run another round with "discover"');
					if (d.decision && to === "done" && d.decision !== "no-go") problems.push('decision.md says go: build it with "research"');
					if (!problems.length && state.mode === "human" && state.approvals.discovery?.decision !== "approve") problems.push("the discovery gate is not approved yet - call rpi_gate with gate: discovery");
					if (!problems.length && d.chosen) state.discovery = { ...(state.discovery ?? { round: 1, sealed: {} }), chosen: d.chosen };
				}
				if (problems.length) return refuse(`\n- ${problems.join("\n- ")}`);
			}
			if (from === "baseline" && to === "research") {
				if (state.size === "discovery") return refuse("a discovery task finds and tests its idea first: go to discover (with discovery/frame.md).");
				if (!state.size) return refuse("size the task first: rpi_config action set_size (small | medium | large | brownfield) with a reason.");
				if (state.size !== "small" && !has(BASELINE_DOC)) {
					return refuse(`write ${BASELINE_DOC} first (code map, build/test commands and durations, targeted test commands, the current test result). Only small tasks may skip it.`);
				}
				state.baseCommit = await gitHead(pi, state.cwd);
			}
			if (from === "research" && to === "research_review") {
				if ((state.size === "large" || state.size === "brownfield") && !has(IMPACT_DOC)) {
					return refuse(`a ${state.size} task needs the impact map ${IMPACT_DOC} (every reference of the touched symbols, public API involved, transitive dependencies) before review.`);
				}
				if (state.size === "medium" && !has(IMPACT_DOC)) notes.push(`Note: no ${IMPACT_DOC}. If a public API, shared type, build file or module boundary may change, write it now; otherwise rpi_record why it is not needed.`);
				state.researchCommit = await gitHead(pi, state.cwd);
			}
			if (from === "research_review" && to === "idea_check") {
				if (!params.idea_title || !params.idea_reasoning) return refuse("pick the best idea: pass idea_title and idea_reasoning.");
				state.idea = { title: params.idea_title, reasoning: params.idea_reasoning };
			}
			if (from === "idea_check" && to === "plan" && state.mode === "human" && state.approvals.research?.decision !== "approve") {
				return refuse("the research gate is not approved yet - call rpi_gate with gate: research.");
			}
			if (from === "plan_review" && to === "implement") {
				if (!state.phases.length) return refuse("set the plan's phases first (rpi_config action set_phases).");
				if (state.mode === "human" && state.approvals.plan?.decision !== "approve") return refuse("the plan gate is not approved yet - call rpi_gate with gate: plan.");
			}
			if (from === "implement_review" && to === "implement" && params.verdict === "pass" && state.phase >= state.phases.length) {
				return refuse(`phase ${state.phase} is the last one; go to final_review instead.`);
			}
			if (from === "implement_review" && to === "implement" && !params.verdict) return refuse('give verdict "pass" (next phase) or "changes" (rework).');
			if (from === "implement_review" && to === "final_review" && (params.verdict === "changes" || state.phase < state.phases.length)) {
				return refuse(`phase ${state.phase}/${state.phases.length} - finish and pass every phase first.`);
			}
			if (from === "final_review" && to === "done" && state.mode === "human" && state.approvals.final?.decision !== "approve") {
				return refuse("the user has not accepted the result - call rpi_gate with gate: final.");
			}

			// Budgets (human-requested loops are free)
			const gate = loopGate(from, to, params.verdict as string | undefined);
			if (gate && !humanDriven) {
				const count = used(state, gate);
				if (count >= state.budgets[gate]) {
					return refuse(
						`the ${gate} budget is used up (${count}/${state.budgets[gate]}). Either raise it with rpi_config set_budget (max ${config.budgetCeiling}) and a reason, or move forward and record the remaining issues as known limitations with rpi_record.`,
					);
				}
				if (gate === "implement_review") state.phaseReworks[String(state.phase)] = count + 1;
				else state.used[gate] = count + 1;
			}

			// Effects
			if (to === "discover") {
				delete state.approvals.discovery;
				if (from === "experiment" && state.discovery) state.discovery.round += 1;
			}
			if (to === "research" || to === "research_review") delete state.approvals.research;
			if (to === "research") {
				delete state.idea;
				delete state.approvals.plan;
				state.phase = 0;
			}
			if (to === "plan") {
				delete state.approvals.plan;
				state.phase = 0;
			}
			if (to === "implement") {
				delete state.approvals.final;
				if (from === "plan_review") state.phase = Math.max(1, state.phase);
				else if (from === "implement_review" && params.verdict === "pass") state.phase += 1;
				else if (from === "final_review") state.phase = Math.min(Math.max(1, params.phase ?? state.phases.length), state.phases.length);
			}
			if (to === "done") {
				state.status = "done";
				delete state.humanRequest;
			}
			if (humanDriven) delete state.humanRequest;

			state.stage = to;
			state.history.push({ at: now(), from, to, reason: params.reason, phase: state.phase || undefined });
			log(state, `**${from} → ${to}**${state.phase && to.startsWith("implement") ? ` (phase ${state.phase})` : ""}: ${params.reason}`);
			progressed(state, ctx);
			if (to === "done") {
				host.set(state, ctx);
				await restoreSessionModel(pi, ctx, state);
				const table = costTable(state);
				fs.writeFileSync(path.join(state.runDir, "costs.md"), `# Costs: ${state.id}\n\n${table}\n\nSubagents from costs.jsonl (one line per task); the orchestrator from its session messages.\n`, "utf8");
				return text(`✓ Flow ${state.id} is done.\n\n${summary(state)}\n\n## Costs (saved to costs.md)\n\n${table}\n\nWrite the final report for the user now (see the rpi-flow skill); include this cost table.`, { stage: to });
			}
			if (to === "plan" || (to === "implement" && from === "plan_review")) {
				const stale = await staleResearch(pi, state);
				if (stale) notes.push(stale);
			}
			const extra = notes.length ? `\n\n${notes.join("\n")}` : "";
			return text(`✓ ${from} → ${to}\n\n${summary(state)}${extra}\n\n${stageCard(to)}\n\n${nextMoves(state)}`, { stage: to });
		},
	});

	pi.registerTool({
		name: "rpi_gate",
		label: "RPI gate",
		defaultActive: false,
		description:
			"Review gate after discovery (stage experiment: go / no-go), research (stage idea_check), plan (plan_review) and implementation (final_review). Human mode: shows your summary to the user and returns their decision and feedback. Auto mode: passes immediately.",
		promptSnippet: "Ask the user to review research / plan / final result (passes automatically in auto mode)",
		parameters: Type.Object({
			gate: StringEnum(["discovery", "research", "plan", "final"]),
			summary: Type.String({ description: "What the user should review: key findings/decisions/changes, risks, and artifact paths. Concise." }),
		}),
		renderCall(args, theme) {
			return new Text(theme.fg("toolTitle", theme.bold("rpi gate ")) + theme.fg("warning", String(args.gate ?? "?")), 0, 0);
		},
		async execute(_id, params, signal, _onUpdate, ctx) {
			const state = requireRun();
			if (!state) return noRun();
			const gate = params.gate as GateName;
			if (state.stage !== GATE_STAGE[gate]) {
				return text(`The ${gate} gate belongs to stage ${GATE_STAGE[gate]}; the flow is at ${state.stage}.`, {}, true);
			}
			const record = (decision: string, by: "user" | "auto", feedback?: string) => {
				if (decision === "approve") {
					state.approvals[gate] = { decision, feedback, by, at: now() };
					delete state.humanRequest;
				} else if (decision !== "stop") {
					state.humanRequest = { gate, decision, feedback, at: now() };
					// An earlier approval of this gate (or a later one) no longer stands.
					for (const g of GATE_ORDER.slice(GATE_ORDER.indexOf(gate))) delete state.approvals[g];
				}
				log(state, `gate **${gate}**: ${decision} (${by})${feedback ? ` - ${oneLine(feedback, 300)}` : ""}`);
				if (feedback) fs.appendFileSync(path.join(state.runDir, "decisions.md"), `- [human feedback, ${gate} gate] ${feedback}\n`, "utf8");
				progressed(state, ctx);
			};

			if (state.mode === "human" && !ctx.hasUI) {
				return text(
					`This is a human-mode flow but there is no interactive UI to ask the user (print/RPC mode). Nothing was approved. Either the user continues in the pi TUI (/rpi resume) or switches the flow to auto (/rpi mode auto); tell them and end your turn.`,
					{ decision: "none" },
					true,
				);
			}
			if (state.mode === "auto") {
				record("approve", "auto");
				return text(
					`Gate ${gate} passed automatically (fully-automated mode). Make sure you completed the self-review checklist for this gate in the stage instructions before continuing.`,
					{ decision: "approve", by: "auto" },
				);
			}

			const options: Record<GateName, [string, string][]> = {
				discovery: [
					["approve", "✓ Approve the decision (go: build the chosen idea / no-go: finish)"],
					["revise", "↺ Another discovery round (write feedback)"],
					["auto", "⚙ Approve and switch to fully-automated mode"],
					["stop", "✗ Stop the flow"],
				],
				research: [
					["approve", "✓ Approve - continue to planning"],
					["revise", "✎ Revise the research / idea (write feedback)"],
					["back:research", "↺ Research again in a new direction (write feedback)"],
					["auto", "⚙ Approve and switch to fully-automated mode"],
					["stop", "✗ Stop the flow"],
				],
				plan: [
					["approve", "✓ Approve - start implementing"],
					["revise", "✎ Revise the plan (write feedback)"],
					["back:research", "↺ Back to research (write feedback)"],
					["auto", "⚙ Approve and switch to fully-automated mode"],
					["stop", "✗ Stop the flow"],
				],
				final: [
					["approve", "✓ Accept - finish the flow"],
					["back:implement", "✎ Fix in implementation (write feedback)"],
					["back:plan", "↺ Back to the plan (write feedback)"],
					["back:research", "↺ Back to research (write feedback)"],
					["stop", "✗ Stop the flow"],
				],
			};
			const rel = path.relative(state.cwd, state.runDir);
			const title = `RPI ${gate} review - ${state.id}\n\n${params.summary}\n\nArtifacts: ${rel}/  (open them in nvim in another pane)`;
			const choice = await ctx.ui.select(
				title,
				options[gate].map(([, label]) => label),
				{ signal, blockedKind: "question" },
			);
			const decision = options[gate].find(([, label]) => label === choice)?.[0];
			if (!decision) {
				return text("The user closed the review without deciding. Ask them in chat what they want, or call rpi_gate again.", { decision: "none" });
			}
			if (decision === "stop") {
				record("stop", "user");
				state.status = "aborted";
				saveState(state);
				host.set(state, ctx);
				await restoreSessionModel(pi, ctx, state);
				return text("The user stopped the flow. Briefly summarize where things stand and end your turn.", { decision });
			}
			if (decision === "auto") {
				state.mode = "auto";
				record("approve", "user", "switched to fully-automated mode");
				return text("Approved. The user switched the flow to fully-automated mode: no more human gates; decide questions yourself and record decisions.", {
					decision: "approve",
					mode: "auto",
				});
			}
			let feedback: string | undefined;
			if (decision !== "approve") {
				feedback = (await ctx.ui.editor(`Feedback for the ${gate} (${decision}):`, "")) || undefined;
			}
			record(decision, "user", feedback);
			const next =
				decision === "approve"
					? "Approved. Continue with the next transition."
					: `The user wants: ${decision}${feedback ? `\nFeedback: ${feedback}` : ""}\nGo back accordingly with rpi_transition (this loop does not count against budgets) and address the feedback.`;
			return text(next, { decision, feedback });
		},
	});

	pi.registerTool({
		name: "rpi_config",
		label: "RPI config",
		defaultActive: false,
		description:
			"Size the task (sets the starting review budgets and which research artifacts are required), set a review budget (max review loops for a gate, with a reason; capped by the ceiling), record the plan's implementation phases (in order; each depends on the previous), or lock preregistrations of a discovery run before their experiments run.",
		promptSnippet: "Size the RPI task, set review budgets or the plan's implementation phases",
		parameters: Type.Object({
			action: StringEnum(["set_size", "set_budget", "set_phases", "preregister"]),
			size: Type.Optional(StringEnum(TASK_SIZES as [string, ...string[]], { description: "set_size: small | medium | large | brownfield | discovery" })),
			ids: Type.Optional(Type.Array(Type.String(), { description: "preregister: idea ids whose discovery/prereg-<id>.md to lock (before any results-<id>.md exists; needs the audited discovery/data/)" })),
			gate: Type.Optional(StringEnum(GATES as [string, ...string[]])),
			max: Type.Optional(Type.Number({ description: "set_budget: max loops" })),
			reason: Type.Optional(Type.String({ description: "set_size / set_budget: why" })),
			phases: Type.Optional(Type.Array(Type.Object({ name: Type.String(), goal: Type.String() }), { description: "set_phases: ordered phases from plan.md" })),
		}),
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const state = requireRun();
			if (!state) return noRun();
			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
			if (params.action === "set_size") {
				if (!params.size || !params.reason) return text("set_size needs size and reason.", {}, true);
				const size = params.size as TaskSize;
				const old = state.size;
				if (size === "discovery" && state.stage !== "baseline" && old !== "discovery") {
					return text(`Size discovery only fits in the baseline stage (discovery comes before research); the flow is at ${state.stage}. Keep the current size, or start a new run for the discovery.`, {}, true);
				}
				if (old === "discovery" && size !== "discovery" && DISCOVERY_STAGES.includes(state.stage)) {
					return text(`The flow is in the ${state.stage} stage of a discovery; finish it (go / no-go) before re-sizing.`, {}, true);
				}
				const usedAny = (gate: Gate) => (gate === "implement_review" ? Math.max(0, ...Object.values(state.phaseReworks)) : used(state, gate));
				state.size = size;
				for (const gate of GATES) {
					state.budgets[gate] = Math.min(config.budgetCeiling, Math.max(usedAny(gate), SIZE_BUDGETS[size][gate]));
				}
				log(state, `task size **${old ?? "-"} → ${size}**: ${params.reason}; budgets ${budgetsLine(state)}`);
				progressed(state, ctx);
				if (size === "discovery") fs.mkdirSync(path.join(state.runDir, "discovery"), { recursive: true });
				const needs =
					size === "discovery"
						? `Discovery: the strategist writes ${FRAME_DOC} (goal, metric, test protocol, kill criteria, lenses, budget) in this stage; then discover -> experiment -> (go) research -> plan -> implement, or (no-go) done. No code baseline needed for greenfield work.`
						: size === "small"
						? "Small: the baseline document is optional; research may go straight to ideas."
						: `Required: ${BASELINE_DOC} before research${size === "large" || size === "brownfield" ? `, ${IMPACT_DOC} before research review` : ` (${IMPACT_DOC} when shared code may change)`}.`;
				return text(`Task size: ${size}. Budgets: ${budgetsLine(state)}\n${needs}`, { size });
			}
			if (params.action === "set_budget") {
				if (!params.gate || params.max === undefined || !params.reason) return text("set_budget needs gate, max and reason.", {}, true);
				const gate = params.gate as Gate;
				const max = Math.floor(params.max);
				if (max < used(state, gate)) return text(`${gate} has already used ${used(state, gate)} loops; the budget cannot go below that.`, {}, true);
				if (max > config.budgetCeiling) return text(`The ceiling is ${config.budgetCeiling} (orchestra.json budgetCeiling).`, {}, true);
				const old = state.budgets[gate];
				state.budgets[gate] = max;
				log(state, `budget **${gate}** ${old} → ${max}: ${params.reason}`);
				progressed(state, ctx);
				return text(`Budget ${gate}: ${old} → ${max}. Current: ${budgetsLine(state)}`, { gate, max });
			}
			if (params.action === "preregister") {
				if (state.stage !== "experiment") return text(`Preregistrations are locked in the experiment stage (before the experimenters run), not at ${state.stage}.`, {}, true);
				if (!params.ids?.length) return text("preregister needs ids (idea ids with a discovery/prereg-<id>.md).", {}, true);
				const dir = path.join(state.runDir, "discovery");
				const disc = (state.discovery ??= { round: 1, sealed: {} });
				// (runs that locked a preregistration before the data step existed go on without it)
				if (disc.data || !Object.keys(disc.sealed).length) {
					const data = await checkData(dir, disc.data);
					if (data.problems.length) return text(`Nothing locked, the shared data is not ready:\n- ${data.problems.join("\n- ")}`, {}, true);
					disc.data = { at: disc.data?.at ?? now(), sums: { ...disc.data?.sums, ...data.sums } };
				}
				disc.alpha ??= frameAlpha(dir); // fixed before the first result, like the kill criteria
				const errors: string[] = [];
				const lockLines: string[] = [];
				for (const id of params.ids.map((i) => i.trim())) {
					const file = path.join(dir, `prereg-${id}.md`);
					if (!/^[\w.-]+$/.test(id)) errors.push(`${id}: ids are letters, digits, . _ -`);
					else if (disc.sealed[id]) errors.push(`${id}: already locked (a changed test is a new version, e.g. ${id}v2)`);
					else if (!fs.existsSync(file) || fs.statSync(file).size < 200) errors.push(`${id}: discovery/prereg-${id}.md is missing or too short`);
					else if (fs.existsSync(path.join(dir, `results-${id}.md`))) errors.push(`${id}: results-${id}.md already exists - a preregistration written after results is not one`);
					else {
						const at = now();
						disc.sealed[id] = { sha256: sha256(file), at };
						lockLines.push(`${disc.sealed[id].sha256}  prereg-${id}.md  ${at.replace(/\.\d+Z$/, "Z")}\n`);
					}
				}
				// Same format as skills/idea-discovery/scripts/prereg.sh, so `prereg.sh verify` works on the run too.
				if (lockLines.length) fs.appendFileSync(path.join(dir, "prereg.lock"), lockLines.join(""), "utf8");
				const locked = lockLines.map((l) => l.split("  ")[1]);
				if (locked.length) log(state, `preregistrations locked: ${locked.join(", ")}`);
				progressed(state, ctx);
				return text(`${locked.length ? `Locked: ${locked.join(", ")}. Experiments may run now; these files must not change.` : "Nothing locked."}${errors.length ? `\nRefused:\n- ${errors.join("\n- ")}` : ""}`, { locked: locked.length }, !!errors.length && !locked.length);
			}
			if (!params.phases?.length) return text("set_phases needs at least one phase.", {}, true);
			if (!["plan", "plan_review", "final_review"].includes(state.stage)) {
				return text(`Phases can be set during plan / plan_review (or final_review before going back), not at ${state.stage}.`, {}, true);
			}
			state.phases = params.phases.map((p) => ({ name: p.name.trim(), goal: p.goal.trim() }));
			state.phase = 0;
			state.phaseReworks = {}; // a new plan: its phases start with fresh rework budgets
			log(state, `phases set: ${state.phases.map((p, i) => `${i + 1}. ${p.name}`).join("; ")}`);
			progressed(state, ctx);
			return text(`Phases recorded (${state.phases.length}):\n${state.phases.map((p, i) => `${i + 1}. ${p.name} - ${p.goal}`).join("\n")}`, {
				phases: state.phases.length,
			});
		},
	});

	pi.registerTool({
		name: "rpi_compact",
		label: "RPI compact",
		defaultActive: false,
		description:
			"Intentional compaction: save your working state to handoff.md in the run directory, then end your turn. The session is compacted and you continue automatically with a fresh context (rpi_status + handoff.md). Use it when told the context is filling up, or before a large stage.",
		promptSnippet: "Write handoff.md and compact the orchestrator's context (continues automatically)",
		parameters: Type.Object({
			handoff: Type.String({
				description:
					"Markdown, what is not on disk yet: the step you are on; work in flight (subagent batch ids, pending question ids); decisions and why; dead ends and why they failed; the next 3 concrete steps; open questions. Stage, budgets, commit and uncommitted files are added for you.",
			}),
		}),
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const state = requireRun();
			if (!state) return noRun();
			const file = path.join(state.runDir, "handoff.md");
			const git = async (...args: string[]) => (await pi.exec("git", args, { cwd: state.cwd, timeout: 10_000 })).stdout.trim();
			const facts = [summary(state), "", `HEAD: ${(await git("log", "-1", "--format=%h %s")) || "(no git)"}`, "Uncommitted:", (await git("status", "--short")) || "(nothing)"].join("\n");
			fs.writeFileSync(file, `# Handoff - ${new Date().toISOString()} (stage ${state.stage}${state.phase ? `, phase ${state.phase}` : ""})\n\n${params.handoff.trim()}\n\n## State (from the run and git)\n\n${facts}\n`, "utf8");
			state.context = { ...(state.context ?? { compactions: 0 }), requested: true };
			log(state, `intentional compaction requested at stage ${state.stage} (handoff.md written)`);
			progressed(state, ctx);
			return text("handoff.md written. End your turn now (no more tool calls): the session will be compacted and you will continue automatically.", { file });
		},
	});

	pi.registerTool({
		name: "rpi_record",
		label: "RPI record",
		defaultActive: false,
		description:
			"Record a decision, assumption, risk or note in the run's decisions.md and log.md. Use it for every decision a human would want to audit, especially in fully-automated mode.",
		promptSnippet: "Record decisions / assumptions / risks for the human to audit later",
		parameters: Type.Object({
			kind: StringEnum(["decision", "assumption", "risk", "note", "known-issue"]),
			text: Type.String(),
		}),
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const state = requireRun();
			if (!state) return noRun();
			fs.appendFileSync(path.join(state.runDir, "decisions.md"), `- [${params.kind}, ${state.stage}] ${params.text}\n`, "utf8");
			log(state, `${params.kind}: ${oneLine(params.text, 300)}`);
			progressed(state, ctx);
			return text(`Recorded ${params.kind}.`, { kind: params.kind });
		},
	});

	// ── /rpi command ─────────────────────────────────────────────────────────
	const SUB = ["status", "cost", "resume", "list", "mode", "abort", "detach", "auto", "human"];
	pi.registerCommand("rpi", {
		description: "Research → plan → implement flow: /rpi [auto|human] <task>, /rpi status|cost|resume|list|mode|abort",
		getArgumentCompletions(prefix) {
			const items = SUB.filter((s) => s.startsWith(prefix.trim())).map((s) => ({ value: s, label: s }));
			return items.length ? items : null;
		},
		async handler(args, ctx) {
			await handleRpiCommand(pi, host, args.trim(), ctx);
		},
	});
}

/**
 * Put the session back on the model it had before /rpi (e.g. the subscription model after a run
 * on the API-key orchestrator), so later chat prompts do not keep billing the run's model.
 */
export async function restoreSessionModel(pi: ExtensionAPI, ctx: ExtensionContext, state: RpiState) {
	const r = state.restoreModel;
	if (!r) return;
	delete state.restoreModel;
	saveState(state);
	const slash = r.model.indexOf("/");
	const model = slash > 0 ? ctx.modelRegistry.find(r.model.slice(0, slash), r.model.slice(slash + 1)) : undefined;
	const ok = !!model && (await pi.setModel(model));
	if (ok && r.thinking) pi.setThinkingLevel(r.thinking as Parameters<ExtensionAPI["setThinkingLevel"]>[0]);
	if (ctx.hasUI) ctx.ui.notify(ok ? `RPI run ended: back to ${r.model}${r.thinking ? ` (${r.thinking})` : ""}.` : `RPI run ended; could not switch back to ${r.model}.`, ok ? "info" : "warning");
}

async function startFlow(pi: ExtensionAPI, host: RpiHost, ctx: ExtensionCommandContext, state: RpiState, resume: boolean) {
	const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
	const o = config.orchestrator;
	const current = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined;
	// Remember the chat model once per run (a resume in a session already on the orchestrator keeps the first one).
	if (o.model && current && current !== o.model && !state.restoreModel) {
		state.restoreModel = { model: current, thinking: pi.getThinkingLevel?.() };
		saveState(state);
	}
	if (o.model) {
		const slash = o.model.indexOf("/");
		const model = slash > 0 ? ctx.modelRegistry.find(o.model.slice(0, slash), o.model.slice(slash + 1)) : undefined;
		if (!model || !(await pi.setModel(model))) ctx.ui.notify(`orchestrator model ${o.model} is not available; keeping ${ctx.model?.id ?? "the current model"}`, "warning");
	}
	if (o.thinking) pi.setThinkingLevel(o.thinking);
	pi.appendEntry("orchestra-rpi", { runDir: state.runDir });
	host.set(state, ctx);
	if (!pi.getSessionName()) pi.setSessionName(`rpi: ${oneLine(state.task, 50)}`);
	const rel = path.relative(ctx.cwd, state.runDir);
	const stale = resume ? await staleResearch(pi, state) : undefined;
	if (stale && ctx.hasUI) ctx.ui.notify(stale, stale.startsWith("⚠") ? "warning" : "info");
	const handoff = resume && fs.existsSync(path.join(state.runDir, "handoff.md")) ? ` Read ${rel}/handoff.md (your last handoff notes).` : "";
	const message = resume
		? `/skill:rpi-flow Resume RPI run ${state.id} (${state.mode} mode, stage ${state.stage}, run dir ${rel}). Call rpi_status first, re-read the artifacts you need, and continue.${handoff}${stale ? `\n\n${stale}` : ""}`
		: `/skill:rpi-flow Start RPI run ${state.id} in ${state.mode} mode. Run dir: ${rel}. Task:\n\n${state.task}`;
	pi.sendUserMessage(message, { expandPromptTemplates: true });
}

async function handleRpiCommand(pi: ExtensionAPI, host: RpiHost, args: string, ctx: ExtensionCommandContext) {
	const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
	const [first = "", ...rest] = args.split(/\s+/);
	const restText = args.slice(first.length).trim();
	const active = host.get();

	if (!args || first === "status") {
		if (!active) {
			ctx.ui.notify("No RPI flow in this session. Start: /rpi <task>  ·  /rpi auto <task>  ·  /rpi resume  ·  /rpi list", "info");
			return;
		}
		ctx.ui.notify(`${summary(active)}\n${nextMoves(active)}`, "info");
		return;
	}
	if (first === "cost") {
		const state = active ?? listRuns(ctx.cwd, config)[0];
		if (!state) return ctx.ui.notify("No RPI run in this project.", "info");
		if (state === active) {
			trackOrchestratorCost(state, ctx);
			saveState(state);
		}
		ctx.ui.notify(`Costs of ${state.id}${state === active ? "" : " (latest run)"}:\n${costTable(state)}`, "info");
		return;
	}
	if (first === "list") {
		const runs = listRuns(ctx.cwd, config);
		ctx.ui.notify(runs.length ? runs.slice(0, 15).map((r) => `${r.id}  ${r.status}  ${r.mode}  ${r.stage}`).join("\n") : "No RPI runs in this project.", "info");
		return;
	}
	if (first === "mode") {
		if (!active) return ctx.ui.notify("No active RPI flow.", "warning");
		const mode = rest[0] === "auto" || rest[0] === "human" ? (rest[0] as Mode) : await ctx.ui.select("Mode for this flow", ["human", "auto"]);
		if (mode !== "auto" && mode !== "human") return;
		active.mode = mode;
		saveState(active);
		log(active, `mode switched to **${mode}** by the user`);
		host.refresh(ctx);
		ctx.ui.notify(`RPI flow is now in ${mode} mode${mode === "auto" ? " - no more gates; the orchestrator decides" : " - gates ask you again"}.`, "info");
		if (!ctx.isIdle()) pi.sendUserMessage(`Note: the user switched the RPI flow to ${mode} mode.`, { deliverAs: "steer" });
		return;
	}
	if (first === "abort") {
		if (!active) return ctx.ui.notify("No active RPI flow.", "warning");
		const ok = await ctx.ui.confirm("Abort RPI flow?", `${active.id} at stage ${active.stage}. Artifacts stay on disk.`);
		if (!ok) return;
		if (!ctx.isIdle()) ctx.abort();
		active.status = "aborted";
		saveState(active);
		log(active, "aborted by the user");
		host.set(active, ctx);
		await restoreSessionModel(pi, ctx, active);
		ctx.ui.notify("RPI flow aborted.", "info");
		return;
	}
	if (first === "detach") {
		if (active) await restoreSessionModel(pi, ctx, active);
		pi.appendEntry("orchestra-rpi", { runDir: null });
		host.set(undefined, ctx);
		ctx.ui.notify("Detached from the RPI flow (it stays on disk; /rpi resume to continue).", "info");
		return;
	}
	if (first === "resume") {
		const runs = listRuns(ctx.cwd, config).filter((r) => r.status === "active");
		let state = rest[0] ? runs.find((r) => r.id.startsWith(rest[0])) : undefined;
		if (!state && runs.length === 1) state = runs[0];
		if (!state && runs.length > 1) {
			const pick = await ctx.ui.select("Resume which RPI run?", runs.map((r) => `${r.id}  (${r.mode}, ${r.stage})`));
			state = runs.find((r) => pick?.startsWith(r.id));
		}
		if (!state) return ctx.ui.notify("No unfinished RPI run found in this project.", "warning");
		if (!ctx.isIdle()) return ctx.ui.notify("Wait until the agent is idle, then /rpi resume.", "warning");
		await startFlow(pi, host, ctx, state, true);
		return;
	}

	// start a new flow
	if (active?.status === "active") {
		const ok = await ctx.ui.confirm("Start a new RPI flow?", `The flow ${active.id} is still active here (it stays on disk and can be resumed).`);
		if (!ok) return;
	}
	if (!ctx.isIdle()) return ctx.ui.notify("Wait until the agent is idle, then start the flow.", "warning");
	let mode: Mode | undefined = first === "auto" || first === "human" ? first : undefined;
	let task = mode ? restText : args;
	if (!task) task = (await ctx.ui.editor("Describe the task for the RPI flow:", "")) ?? "";
	if (!task.trim()) return;
	if (!mode) {
		const choices = [
			"human - you review after research, plan and implementation",
			"auto - fully automated (overnight); the orchestrator decides everything",
		];
		if (config.defaultMode === "auto") choices.reverse();
		const pick = await ctx.ui.select("How should this flow run?", choices);
		if (!pick) return;
		mode = pick.startsWith("auto") ? "auto" : "human";
	}
	const state = createRun(ctx.cwd, config, task.trim(), mode);
	await startFlow(pi, host, ctx, state, false);
}
