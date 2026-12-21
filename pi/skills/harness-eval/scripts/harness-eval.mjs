#!/usr/bin/env node
// Collect the results of a harness comparison: one row per variant label, averaged over its
// /rpi run directories. No dependencies.
//
//   node harness-eval.mjs <label>=<run-dir>[,<run-dir>...] ... [--json]
//
// A run directory is a pi /rpi run dir (thoughts/rpi/<run-id>/) with state.json, costs.jsonl,
// log.md and decisions.md. Missing files/fields print '?' (JSON null), not an error.
// Exit codes: 0 ok, 2 bad arguments.
import fs from "node:fs";
import path from "node:path";

const GATES = ["discovery", "research_review", "idea_check", "plan_review", "implement_review", "final_review"];
const USAGE = "usage: harness-eval.mjs <label>=<run-dir>[,<run-dir>...] ... [--json]";

function fail(msg) {
	console.error(`harness-eval: ${msg}\n${USAGE}`);
	process.exit(2);
}

function parseArgs(argv) {
	let json = false;
	const labels = [];
	const seen = new Set();
	for (const a of argv) {
		if (a === "--json") {
			json = true;
			continue;
		}
		if (a.startsWith("-")) fail(`unknown option: ${a}`);
		const eq = a.indexOf("=");
		if (eq <= 0 || eq === a.length - 1) fail(`bad argument (want <label>=<run-dir>[,<run-dir>...]): ${a}`);
		const label = a.slice(0, eq);
		const dirs = a.slice(eq + 1).split(",");
		if (!label.trim()) fail(`empty label: ${a}`);
		if (dirs.some((d) => !d.trim())) fail(`empty run dir in: ${a}`);
		if (seen.has(label)) fail(`duplicate label: ${label}`);
		seen.add(label);
		labels.push({ label, dirs });
	}
	if (!labels.length) fail("no labels given");
	return { json, labels };
}

const readText = (file) => {
	try {
		return fs.readFileSync(file, "utf8");
	} catch {
		return undefined;
	}
};
const readJson = (file) => {
	try {
		return JSON.parse(fs.readFileSync(file, "utf8"));
	} catch {
		return undefined;
	}
};

function loadRun(dir) {
	const state = (() => {
		const s = readJson(path.join(dir, "state.json"));
		if (!s || typeof s !== "object" || s.version !== 1 || typeof s.stage !== "string") return undefined;
		return s;
	})();
	const log = readText(path.join(dir, "log.md"));
	const costsText = readText(path.join(dir, "costs.jsonl"));
	const decisionsText = readText(path.join(dir, "decisions.md"));

	// Subagent tasks and cost from costs.jsonl (same line shape as subagent.ts writes).
	const roles = new Map();
	let subCost = null;
	let tasks = null;
	let failed = null;
	if (costsText !== undefined) {
		subCost = 0;
		tasks = 0;
		failed = 0;
		for (const line of costsText.split("\n")) {
			if (!line.trim()) continue;
			let r;
			try {
				r = JSON.parse(line);
			} catch {
				continue;
			}
			tasks += 1;
			if (r.status !== "completed") failed += 1;
			const c = Number(r.cost);
			if (Number.isFinite(c)) {
				subCost += c;
				const role = String(r.role ?? "?");
				roles.set(role, (roles.get(role) ?? 0) + c);
			}
		}
	}

	// Orchestrator cost from state.json (summed by rpi.ts from its session messages).
	let orchCost = null;
	if (state?.costs && Number.isFinite(Number(state.costs.orchestrator))) {
		orchCost = Number(state.costs.orchestrator);
	}
	if (orchCost !== null) roles.set("orchestrator", (roles.get("orchestrator") ?? 0) + orchCost);
	const totalCost = orchCost !== null && subCost !== null ? orchCost + subCost : null;

	// Wall time: first to last timestamp in log.md, else createdAt/updatedAt/history in state.json.
	let wallMs = null;
	const logTimes = [];
	for (const line of (log ?? "").split("\n")) {
		const m = line.match(/^- (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
		if (!m) continue;
		const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).getTime();
		if (Number.isFinite(t)) logTimes.push(t);
	}
	const logSpan = logTimes.length >= 2 ? Math.max(...logTimes) - Math.min(...logTimes) : null;
	const stateTimes = [];
	if (state) {
		for (const t of [state.createdAt, state.updatedAt, ...(Array.isArray(state.history) ? state.history.map((h) => h?.at) : [])]) {
			const ms = typeof t === "string" ? Date.parse(t) : NaN;
			if (Number.isFinite(ms)) stateTimes.push(ms);
		}
	}
	const stateSpan = stateTimes.length >= 2 ? Math.max(...stateTimes) - Math.min(...stateTimes) : null;
	if (logSpan !== null && logSpan > 0) wallMs = logSpan;
	else if (stateSpan !== null) wallMs = stateSpan;
	else if (logSpan !== null) wallMs = logSpan;

	// Review loops per gate from state.json; implement_review is per-phase (phaseReworks).
	let loops = null;
	let changes = null;
	if (state) {
		const used = state.used ?? {};
		const pr = state.phaseReworks ?? {};
		const impl = Object.values(pr).reduce((s, x) => s + (Number(x) || 0), 0);
		loops = {
			discovery: Number(used.discovery) || 0,
			research_review: Number(used.research_review) || 0,
			idea_check: Number(used.idea_check) || 0,
			plan_review: Number(used.plan_review) || 0,
			implement_review: impl,
			final_review: Number(used.final_review) || 0,
		};
		changes = impl;
	}

	// Refused transitions are not written by the current rpi.ts; if a log records them, count
	// them. Do not match "Rejected the suggestion" in a decision line.
	let refused = null;
	if (log !== undefined) {
		refused = log
			.split("\n")
			.filter((l) => /\brefused\b|\bCannot go\b|\brejected transition\b/i.test(l)).length;
	}

	// rpi_record entries: "- [decision|assumption|risk|note|known-issue, <stage>] ..." (human feedback excluded).
	let decisions = null;
	if (decisionsText !== undefined) {
		decisions = decisionsText
			.split("\n")
			.filter((l) => /^- \[(decision|assumption|risk|note|known-issue), /.test(l)).length;
	}

	let done = null;
	if (state) done = state.status === "done" || state.stage === "done";

	return { state, roles, totalCost, wallMs, tasks, failed, loops, changes, refused, decisions, done };
}

function statStrict(values) {
	if (!values.length || values.some((v) => typeof v !== "number" || !Number.isFinite(v))) return null;
	const sum = values.reduce((a, b) => a + b, 0);
	return { avg: sum / values.length, min: Math.min(...values), max: Math.max(...values) };
}
function avgStrict(values) {
	const s = statStrict(values);
	return s ? s.avg : null;
}

function summarize(label, dirs) {
	const runs = dirs.map(loadRun);
	const n = runs.length;
	const cost = statStrict(runs.map((r) => r.totalCost));
	const wall = statStrict(runs.map((r) => r.wallMs));
	const tasks = avgStrict(runs.map((r) => r.tasks));
	const failed = avgStrict(runs.map((r) => r.failed));
	const changes = avgStrict(runs.map((r) => r.changes));
	const refused = avgStrict(runs.map((r) => r.refused));
	const decisions = avgStrict(runs.map((r) => r.decisions));

	let loops = null;
	if (runs.every((r) => r.loops !== null)) {
		loops = {};
		for (const g of GATES) loops[g] = avgStrict(runs.map((r) => r.loops[g]));
		if (Object.values(loops).some((v) => v === null)) loops = null;
	}

	let done = null;
	if (runs.every((r) => r.done !== null)) {
		const count = runs.filter((r) => r.done).length;
		done = count === n ? "done" : count === 0 ? "not done" : `${count}/${n} done`;
	}

	let topRoles = null;
	if (runs.every((r) => r.totalCost !== null)) {
		const totals = new Map();
		for (const r of runs) {
			for (const [role, c] of r.roles) totals.set(role, (totals.get(role) ?? 0) + c);
		}
		topRoles = [...totals]
			.map(([role, sum]) => ({ role, costUsd: sum / n }))
			.sort((a, b) => b.costUsd - a.costUsd || a.role.localeCompare(b.role))
			.slice(0, 3);
	}

	return { label, runs: n, costUsd: cost, wallTimeMs: wall, tasks, failed, loops, changes, refused, decisions, done, topRoles };
}

function fmtNum(v) {
	if (v === null || v === undefined) return "?";
	return String(Math.round(v * 100) / 100);
}
function fmtMoney(v) {
	return `$${v.toFixed(3)}`;
}
function fmtDur(ms) {
	const s = Math.round(ms / 1000);
	if (s < 60) return `${s}s`;
	const m = Math.round(s / 60);
	if (m < 60) return `${m}m`;
	const h = Math.floor(m / 60);
	const mm = m % 60;
	if (h < 24) return mm ? `${h}h${String(mm).padStart(2, "0")}m` : `${h}h`;
	const d = Math.floor(h / 24);
	const hh = h % 24;
	return hh ? `${d}d${hh}h` : `${d}d`;
}
function fmtStat(stat, fmt) {
	if (!stat) return "?";
	return `${fmt(stat.avg)} [${fmt(stat.min)}-${fmt(stat.max)}]`;
}
function mdCell(s) {
	return String(s).replace(/\|/g, "\\|");
}

function toMarkdown(rows) {
	const header = [
		"Label",
		"Runs",
		"Cost USD (avg [min-max])",
		"Wall time (avg [min-max])",
		"Tasks",
		"Failed",
		"Loops (disc/res/idea/plan/impl/final)",
		"Changes",
		"Refused",
		"Decisions",
		"Final stage",
		"Top 3 roles",
	];
	const lines = [
		`| ${header.join(" | ")} |`,
		`| ${header.map(() => "---").join(" | ")} |`,
	];
	for (const r of rows) {
		const loops = r.loops ? GATES.map((g) => fmtNum(r.loops[g])).join("/") : "?";
		const top = r.topRoles ? r.topRoles.map((x) => `${x.role} ${fmtMoney(x.costUsd)}`).join("; ") : "?";
		const cells = [
			mdCell(r.label),
			String(r.runs),
			fmtStat(r.costUsd, fmtMoney),
			fmtStat(r.wallTimeMs, fmtDur),
			fmtNum(r.tasks),
			fmtNum(r.failed),
			loops,
			fmtNum(r.changes),
			fmtNum(r.refused),
			fmtNum(r.decisions),
			r.done ?? "?",
			mdCell(top),
		];
		lines.push(`| ${cells.join(" | ")} |`);
	}
	return lines.join("\n");
}

const { json, labels } = parseArgs(process.argv.slice(2));
const rows = labels.map(({ label, dirs }) => summarize(label, dirs));
if (json) console.log(JSON.stringify({ labels: rows }, null, 2));
else console.log(toMarkdown(rows));
