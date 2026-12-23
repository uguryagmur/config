/**
 * orchestra.json - who runs with which model / thinking level, plus limits.
 *
 * Files (later wins):
 *   built-in defaults  <  ~/.pi/agent/orchestra.json  <  <project>/.pi/orchestra.json (trusted projects only)
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { CONFIG_DIR_NAME, getAgentDir } from "@earendil-works/pi-coding-agent";
import { isThinkingLevel, type Mode } from "./shared.ts";

export interface ModelChoice {
	/** "provider/model-id". Empty / missing = inherit. */
	model?: string;
	/** Thinking level. Missing = inherit. */
	thinking?: ThinkingLevel;
}

export type Gate = "discovery" | "research_review" | "idea_check" | "plan_review" | "implement_review" | "final_review";
/** Loop budgets. discovery = extra discovery rounds (experiment -> discover). */
export const GATES: Gate[] = ["discovery", "research_review", "idea_check", "plan_review", "implement_review", "final_review"];

export interface OrchestraConfig {
	/** Model for the main session while an rpi flow runs (the orchestrator). */
	orchestrator: ModelChoice;
	/** Fallback for every subagent role that has no entry in `roles`. */
	defaults: ModelChoice;
	/** Per-role model / thinking, keyed by agent name (see pi/agents/*.md). */
	roles: Record<string, ModelChoice>;
	/**
	 * "provider/model" -> "provider/model" to use instead when a model is unavailable (no
	 * credentials), fails with a provider error (credits, quota, auth) or declines the request,
	 * before doing any work. Followed as a chain, at most 3 steps. Models without an entry fail
	 * with the reason.
	 */
	fallbacks: Record<string, string>;
	/**
	 * Provider swaps for subagents started OUTSIDE an /rpi run, e.g. {"anthropic-api": "anthropic"}:
	 * roles configured on the API-key provider use the subscription (OAuth) provider in normal
	 * chats, so the API key is only billed by /rpi runs.
	 */
	providerOutsideRpi: Record<string, string>;
	/** Mode a new /rpi flow uses when none is given: "human" asks for review at gates. */
	defaultMode: Mode;
	/** Max subagents running at the same time (per pi process). */
	maxConcurrency: number;
	/** Max tasks in one subagent call. */
	maxParallelTasks: number;
	/** How deep subagents may delegate (1 = subagents cannot spawn subagents). */
	maxDepth: number;
	/** A child waits this long for an answer from its parent before deciding itself. */
	questionTimeoutMinutes: { auto: number; human: number };
	/** Kill a subagent that runs longer than this (0 = no limit). */
	taskTimeoutMinutes: number;
	/** Where rpi / ralph / dataflow artifacts are written, relative to the project root. */
	artifactsDir: string;
	/** Keep each subagent's session file (in ~/.pi/agent/orchestra/sessions) for later inspection. */
	persistSubagentSessions: boolean;
	/** Starting review budgets per rpi gate; the orchestrator adjusts them per task. */
	budgets: Record<Gate, number>;
	/** Hard upper limit for any review budget. */
	budgetCeiling: number;
	/** How often an unattended (auto) flow is nudged to continue when the model stops early. */
	autoNudges: number;
	/**
	 * Intentional compaction for the rpi orchestrator: at this context usage (percent of the
	 * model's window) it is asked to write handoff.md and compact (0 = off). ACE-FCA keeps
	 * the window at 40-60%.
	 */
	contextCompactPercent: number;
	/**
	 * The same as an absolute size (0 = off): whichever is reached first triggers. Needed for
	 * 1M-token models, where 60% would be 600k tokens re-read (and paid for) on every turn.
	 */
	contextCompactTokens: number;
	/** Sandboxed shell of subagents (sandbox.ts): roles with network access, extra writable directories. */
	sandbox: { enabled: boolean; network: string[]; writable: string[] };
	ralph: { maxIterations: number; completionMarker: string; maxConsecutiveFailures: number };
}

export const DEFAULT_CONFIG: OrchestraConfig = {
	orchestrator: {},
	defaults: {},
	roles: {},
	fallbacks: {},
	providerOutsideRpi: {},
	defaultMode: "human",
	maxConcurrency: 4,
	maxParallelTasks: 8,
	maxDepth: 2,
	questionTimeoutMinutes: { auto: 20, human: 240 },
	taskTimeoutMinutes: 90,
	artifactsDir: "thoughts",
	persistSubagentSessions: true,
	budgets: { discovery: 1, research_review: 2, idea_check: 1, plan_review: 2, implement_review: 2, final_review: 2 },
	budgetCeiling: 6,
	autoNudges: 3,
	contextCompactPercent: 60,
	contextCompactTokens: 150_000,
	sandbox: { enabled: true, network: ["gatherer", "experimenter", "experiment-auditor", "worker", "ralph"], writable: [] },
	ralph: { maxIterations: 25, completionMarker: "<promise>COMPLETE</promise>", maxConsecutiveFailures: 3 },
};

/**
 * Context pressure of the orchestrator against contextCompactPercent / contextCompactTokens.
 * over = ask for intentional compaction; forced = compact even without handoff notes
 * (threshold + 15 points, max 90%, or 1.25 x the token limit). Undefined = unknown / off.
 */
export function contextPressure(usage: { tokens: number | null; percent: number | null } | undefined, config: OrchestraConfig) {
	if (!usage || usage.percent == null) return undefined;
	const pct = config.contextCompactPercent;
	const cap = config.contextCompactTokens;
	if (!pct && !cap) return undefined;
	const tokens = usage.tokens ?? 0;
	const over = (!!pct && usage.percent >= pct) || (!!cap && tokens >= cap);
	const forced = (!!pct && usage.percent >= Math.min(90, pct + 15)) || (!!cap && tokens >= cap * 1.25);
	const limits = [pct ? `${pct}%` : "", cap ? `${Math.round(cap / 1000)}k tokens` : ""].filter(Boolean).join(" or ");
	return { over, forced, describe: `${Math.round(usage.percent)}% / ${Math.round(tokens / 1000)}k tokens (compaction threshold ${limits})` };
}

export const userConfigPath = () => path.join(getAgentDir(), "orchestra.json");
export const projectConfigPath = (cwd: string) => path.join(cwd, CONFIG_DIR_NAME, "orchestra.json");

function readJson(file: string): Record<string, unknown> | undefined {
	try {
		const data = JSON.parse(fs.readFileSync(file, "utf8"));
		return data && typeof data === "object" && !Array.isArray(data) ? data : undefined;
	} catch {
		return undefined;
	}
}

function cleanChoice(value: unknown): ModelChoice {
	const out: ModelChoice = {};
	if (value && typeof value === "object") {
		const v = value as Record<string, unknown>;
		if (typeof v.model === "string" && v.model.trim()) out.model = v.model.trim();
		if (isThinkingLevel(v.thinking)) out.thinking = v.thinking;
	}
	return out;
}

function merge(base: OrchestraConfig, raw: Record<string, unknown> | undefined): OrchestraConfig {
	if (!raw) return base;
	const next: OrchestraConfig = structuredClone(base);
	const num = (v: unknown, min: number) => (typeof v === "number" && Number.isFinite(v) && v >= min ? v : undefined);
	if (raw.orchestrator) next.orchestrator = { ...next.orchestrator, ...cleanChoice(raw.orchestrator) };
	if (raw.defaults) next.defaults = { ...next.defaults, ...cleanChoice(raw.defaults) };
	if (raw.roles && typeof raw.roles === "object") {
		for (const [role, choice] of Object.entries(raw.roles as Record<string, unknown>)) {
			next.roles[role] = { ...(next.roles[role] ?? {}), ...cleanChoice(choice) };
		}
	}
	if (raw.fallbacks && typeof raw.fallbacks === "object") {
		for (const [from, to] of Object.entries(raw.fallbacks as Record<string, unknown>)) {
			if (typeof to === "string" && to.includes("/") && from.includes("/")) next.fallbacks[from] = to.trim();
		}
	}
	if (raw.providerOutsideRpi && typeof raw.providerOutsideRpi === "object") {
		for (const [from, to] of Object.entries(raw.providerOutsideRpi as Record<string, unknown>)) {
			if (typeof to === "string" && to.trim()) next.providerOutsideRpi[from] = to.trim();
		}
	}
	if (raw.defaultMode === "auto" || raw.defaultMode === "human") next.defaultMode = raw.defaultMode;
	next.maxConcurrency = num(raw.maxConcurrency, 1) ?? next.maxConcurrency;
	next.maxParallelTasks = num(raw.maxParallelTasks, 1) ?? next.maxParallelTasks;
	next.maxDepth = num(raw.maxDepth, 0) ?? next.maxDepth;
	next.taskTimeoutMinutes = num(raw.taskTimeoutMinutes, 0) ?? next.taskTimeoutMinutes;
	next.budgetCeiling = num(raw.budgetCeiling, 1) ?? next.budgetCeiling;
	next.autoNudges = num(raw.autoNudges, 0) ?? next.autoNudges;
	const pct = num(raw.contextCompactPercent, 0);
	if (pct !== undefined && pct <= 95) next.contextCompactPercent = pct;
	next.contextCompactTokens = num(raw.contextCompactTokens, 0) ?? next.contextCompactTokens;
	if (typeof raw.artifactsDir === "string" && raw.artifactsDir.trim()) next.artifactsDir = raw.artifactsDir.trim();
	if (typeof raw.persistSubagentSessions === "boolean") next.persistSubagentSessions = raw.persistSubagentSessions;
	const q = raw.questionTimeoutMinutes as Record<string, unknown> | undefined;
	if (q && typeof q === "object") {
		next.questionTimeoutMinutes.auto = num(q.auto, 1) ?? next.questionTimeoutMinutes.auto;
		next.questionTimeoutMinutes.human = num(q.human, 1) ?? next.questionTimeoutMinutes.human;
	}
	const b = raw.budgets as Record<string, unknown> | undefined;
	if (b && typeof b === "object") {
		for (const gate of Object.keys(next.budgets) as Gate[]) next.budgets[gate] = num(b[gate], 0) ?? next.budgets[gate];
	}
	const s = raw.sandbox as Record<string, unknown> | undefined;
	if (s && typeof s === "object") {
		const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined);
		if (typeof s.enabled === "boolean") next.sandbox.enabled = s.enabled;
		next.sandbox.network = strings(s.network) ?? next.sandbox.network;
		next.sandbox.writable = strings(s.writable) ?? next.sandbox.writable;
	}
	const r = raw.ralph as Record<string, unknown> | undefined;
	if (r && typeof r === "object") {
		next.ralph.maxIterations = num(r.maxIterations, 1) ?? next.ralph.maxIterations;
		next.ralph.maxConsecutiveFailures = num(r.maxConsecutiveFailures, 1) ?? next.ralph.maxConsecutiveFailures;
		if (typeof r.completionMarker === "string" && r.completionMarker) next.ralph.completionMarker = r.completionMarker;
	}
	return next;
}

export function loadConfig(cwd: string, projectTrusted: boolean): OrchestraConfig {
	let config = merge(structuredClone(DEFAULT_CONFIG), readJson(userConfigPath()));
	if (projectTrusted) config = merge(config, readJson(projectConfigPath(cwd)));
	return config;
}

/**
 * Updates one key of a config file, keeping everything else (and a symlinked
 * file stays a symlink: we write through it instead of replacing it).
 */
export function updateConfigFile(file: string, mutate: (raw: Record<string, unknown>) => void): void {
	const raw = readJson(file) ?? {};
	mutate(raw);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, `${JSON.stringify(raw, null, 2)}\n`, "utf8");
}

export function setChoice(file: string, target: "orchestrator" | "defaults" | { role: string }, choice: ModelChoice): void {
	updateConfigFile(file, (raw) => {
		const clean: Record<string, string> = {};
		if (choice.model) clean.model = choice.model;
		if (choice.thinking) clean.thinking = choice.thinking;
		if (typeof target === "string") {
			if (Object.keys(clean).length) raw[target] = clean;
			else delete raw[target];
			return;
		}
		const roles = (raw.roles && typeof raw.roles === "object" ? raw.roles : {}) as Record<string, unknown>;
		if (Object.keys(clean).length) roles[target.role] = clean;
		else delete roles[target.role];
		raw.roles = roles;
	});
}
