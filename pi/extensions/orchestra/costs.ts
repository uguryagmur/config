/**
 * Cost report after every request, and the bookkeeping that makes subagents count.
 *
 * Subagents run in their own sessions, so the parent records their usage with
 * pi.appendUsage() while they work (subagent.ts, ralph.ts -> recordUsage). That makes pi's
 * footer and /session include them, live and per model, and leaves one source of truth: the
 * session's entries. A report is a summary of the entries since the previous report.
 *
 * The report is a custom entry: shown in the conversation, never sent to the model.
 *   /cost        the whole session           PI_COST=0   no report after each request
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Usage } from "@earendil-works/pi-ai";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { formatDuration, formatTokens } from "./shared.ts";

export const REPORT_TYPE = "cost-report";
export const SUBAGENT_KIND = "subagent";

// ── usage arithmetic ─────────────────────────────────────────────────────────

type TokenKind = "input" | "output" | "cacheRead" | "cacheWrite";
const TOKEN_KINDS: TokenKind[] = ["output", "cacheWrite", "cacheRead", "input"];
const KIND_LABEL: Record<TokenKind, string> = { input: "input", output: "output", cacheRead: "cache read", cacheWrite: "cache write" };

export const zeroUsage = (): Usage => ({
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
});

/** Adds `add` to `sum` in place. Tolerates missing fields: usage also comes from other processes. */
export function accumulate(sum: Usage, add: Partial<Usage> | undefined): Usage {
	if (!add) return sum;
	for (const k of TOKEN_KINDS) {
		sum[k] += add[k] ?? 0;
		sum.totalTokens += add[k] ?? 0;
		sum.cost[k] += add.cost?.[k] ?? 0;
	}
	sum.cost.total += add.cost?.total ?? 0;
	return sum;
}

// ── subagent usage: ledger in the runner -> usage entries in the parent ─────────────

/** What one subagent task spent on one model. Nested subagents keep their own role and id. */
export interface LedgerRow {
	role: string;
	/** Unique per task, so tasks can be counted. */
	task: string;
	/** The task that started this one; "-" for tasks of the main session. */
	parent: string;
	label: string;
	provider: string;
	model: string;
	usage: Usage;
	turns: number;
	/** Tool calls the model made. */
	tools: number;
}

/** The `note` of a usage entry: "<role> <task id> +<turns>/<tool calls> <parent id> <label>". */
export const formatNote = (r: Pick<LedgerRow, "role" | "task" | "turns" | "tools" | "parent" | "label">) =>
	`${r.role.replace(/\s+/g, "-")} ${r.task} +${r.turns}/${r.tools} ${r.parent} ${r.label.replace(/\s+/g, " ").trim()}`;
export function parseNote(note: string | undefined): Pick<LedgerRow, "role" | "task" | "turns" | "tools" | "parent" | "label"> {
	// (the first version of the format ended after the turns)
	const m = note?.match(/^(\S+) (\S+) \+(\d+)(?:\/(\d+) (\S+) (.*))?$/);
	if (!m) return { role: note?.trim() || "subagent", task: "-", turns: 0, tools: 0, parent: "-", label: "" };
	return { role: m[1], task: m[2], turns: Number(m[3]), tools: Number(m[4] ?? 0), parent: m[5] ?? "-", label: m[6] || m[1] };
}

export class UsageLedger {
	private rows = new Map<string, LedgerRow>();

	add(who: Pick<LedgerRow, "role" | "task" | "parent" | "label" | "provider" | "model">, usage: Partial<Usage> | undefined, turns = 0, tools = 0) {
		const key = `${who.task}\n${who.role}\n${who.provider}/${who.model}`;
		let row = this.rows.get(key);
		if (!row) this.rows.set(key, (row = { ...who, usage: zeroUsage(), turns: 0, tools: 0 }));
		accumulate(row.usage, usage);
		row.turns += turns;
		row.tools += tools;
	}

	/** Everything added since the last call. */
	drain(): LedgerRow[] {
		const rows = [...this.rows.values()].filter((r) => r.turns || r.usage.totalTokens || r.usage.cost.total);
		this.rows.clear();
		return rows;
	}
}

/** Tool calls in an assistant message. */
export const countToolCalls = (content: unknown) => (Array.isArray(content) ? content.filter((c) => c?.type === "toolCall").length : 0);

/** Moves what a subagent has spent since the last call into this session's totals. */
export function recordUsage(pi: Pick<ExtensionAPI, "appendUsage">, ledger: UsageLedger) {
	for (const r of ledger.drain()) {
		pi.appendUsage({ kind: SUBAGENT_KIND, provider: r.provider, model: r.model, usage: r.usage, note: formatNote(r) });
	}
}

// ── report ───────────────────────────────────────────────────────────────────

export interface ReportRow {
	who: string;
	group: "main" | "subagent" | "other";
	model: string;
	tasks: number;
	turns: number;
	/** Missing in reports saved by older versions. */
	tools?: number;
	usage: Usage;
}

/** One subagent call (on one model), in the order of the tree: every call is followed by its own calls. */
export interface CallRow {
	label: string;
	depth: number;
	model: string;
	turns: number;
	tools: number;
	cost: number;
	tokens: number;
}

export interface CostReport {
	scope: "request" | "session";
	rows: ReportRow[];
	calls?: CallRow[];
	total: Usage;
	/** Cost of the whole session so far. */
	sessionCost: number;
	durationMs?: number;
}

type Entry = {
	type: string;
	customType?: string;
	kind?: string;
	provider?: string;
	model?: string;
	note?: string;
	usage?: Usage;
	data?: unknown;
	message?: { role: string; provider?: string; model?: string; responseModel?: string; toolName?: string; content?: unknown; usage?: Usage };
};

/** Groups session entries by who spent the money and on which model, most expensive first. */
export function summarize(entries: readonly Entry[]): { rows: ReportRow[]; total: Usage } {
	const rows = new Map<string, ReportRow & { ids: Set<string> }>();
	const add = (group: ReportRow["group"], who: string, model: string, usage: Usage, turns: number, tools = 0, task?: string) => {
		const key = `${group}\n${who}\n${model}`;
		let row = rows.get(key);
		if (!row) rows.set(key, (row = { who, group, model, tasks: 0, turns: 0, tools: 0, usage: zeroUsage(), ids: new Set() }));
		accumulate(row.usage, usage);
		row.turns += turns;
		row.tools = (row.tools ?? 0) + tools;
		if (task) row.ids.add(task);
	};
	for (const e of entries) {
		const m = e.message;
		if (e.type === "message" && m?.usage) {
			if (m.role === "assistant") add("main", "main", `${m.provider}/${m.responseModel ?? m.model}`, m.usage, 1, countToolCalls(m.content));
			else if (m.role === "toolResult") add("other", `tool ${m.toolName ?? "?"}`, "-", m.usage, 0);
		} else if (e.type === "usage" && e.usage) {
			const model = `${e.provider}/${e.model}`;
			if (e.kind === SUBAGENT_KIND) {
				const n = parseNote(e.note);
				add("subagent", n.role, model, e.usage, n.turns, n.tools, n.task);
			} else add("other", e.kind === "cache_warm" ? "cache warming" : (e.kind ?? "other"), model, e.usage, 0);
		} else if ((e.type === "compaction" || e.type === "branch_summary") && e.usage) {
			add("other", e.type === "compaction" ? "compaction" : "branch summary", "-", e.usage, 0);
		}
	}
	const total = zeroUsage();
	const out = [...rows.values()]
		.filter((r) => r.usage.totalTokens || r.usage.cost.total)
		.map(({ ids, ...r }) => ({ ...r, tasks: ids.size }))
		.sort((a, b) => b.usage.cost.total - a.usage.cost.total || b.usage.totalTokens - a.usage.totalTokens);
	for (const r of out) accumulate(total, r.usage);
	return { rows: out, total };
}

/** Every subagent call, its own calls right after it, in the order they started spending. */
export function callTree(entries: readonly Entry[]): CallRow[] {
	type Node = CallRow & { task: string; parent: string };
	const nodes = new Map<string, Node>();
	for (const e of entries) {
		if (e.type !== "usage" || e.kind !== SUBAGENT_KIND || !e.usage) continue;
		const n = parseNote(e.note);
		const model = `${e.provider}/${e.model}`;
		const key = `${n.task}\n${model}`;
		let node = nodes.get(key);
		if (!node) nodes.set(key, (node = { label: n.label, depth: 0, model, turns: 0, tools: 0, cost: 0, tokens: 0, task: n.task, parent: n.parent }));
		node.turns += n.turns;
		node.tools += n.tools;
		node.cost += e.usage.cost.total;
		node.tokens += e.usage.totalTokens;
	}
	const all = [...nodes.values()];
	const known = new Set(all.map((n) => n.task));
	const out: CallRow[] = [];
	const seen = new Set<string>();
	const visit = (parent: string | undefined, depth: number) => {
		for (const n of all) {
			// a parent that spent nothing in this period (or is unknown) does not hide its calls
			if (parent === undefined ? known.has(n.parent) && n.parent !== n.task : n.parent !== parent) continue;
			const { task, parent: _p, ...row } = n;
			out.push({ ...row, depth });
			if (seen.has(task)) continue; // a task on two models has two lines, its calls are listed once
			seen.add(task);
			visit(task, depth + 1);
		}
	};
	visit(undefined, 0);
	return out;
}

const isRequestReport = (e: Entry) => e.type === "custom" && e.customType === REPORT_TYPE && (e.data as CostReport | undefined)?.scope === "request";

/** Entries since the previous request report; in a session without one, since the last user message. */
export function sinceLastReport(entries: readonly Entry[]): Entry[] {
	let start = entries.findLastIndex(isRequestReport);
	if (start < 0) start = entries.findLastIndex((e) => e.type === "message" && e.message?.role === "user");
	return entries.slice(start + 1);
}

// ── rendering ────────────────────────────────────────────────────────────────

export const money = (x: number) => (x > 0 && x < 0.0005 ? "<$0.001" : `$${x.toFixed(x < 0.9995 ? 3 : 2)}`);
const pad = (s: string, w: number, right: boolean) => {
	const fill = " ".repeat(Math.max(0, w - visibleWidth(s)));
	return right ? fill + s : s + fill;
};

/** Calls shown until the report is expanded (Ctrl+O). */
const MAX_CALLS = 25;

/**
 * Plain-text lines of a report; columns are dropped when the terminal is narrow. The table ends
 * with the session's total, which is the number in pi's footer.
 */
export function reportLines(r: CostReport, width: number, expanded = false): { head: string; table: string[]; split: string } {
	const total = r.total.cost.total;
	const head = [
		`${r.scope === "session" ? "Cost of this session" : "Cost of this request"} ${money(total)}`,
		...(r.durationMs !== undefined ? [formatDuration(r.durationMs)] : []),
	].join(" · ");
	const share = (x: number) => (total > 0 ? `${Math.round((100 * x) / total)}%` : "-");
	const who = (row: ReportRow) => (row.tasks > 1 ? `${row.who} ×${row.tasks}` : row.who);
	const short = (model: string) => (width < 90 ? model.replace(/^[^/]+\//, "") : model);
	// [header, value, right-aligned, dropped below this width]
	const columns: [string, (row: ReportRow) => string, boolean, number][] = [
		["who", who, false, 0],
		["model", (row) => short(row.model), false, 0],
		["turns", (row) => (row.turns ? String(row.turns) : "-"), true, 64],
		["tools", (row) => (row.tools ? String(row.tools) : "-"), true, 70],
		["in", (row) => formatTokens(row.usage.input), true, 100],
		["out", (row) => formatTokens(row.usage.output), true, 76],
		["cache read", (row) => formatTokens(row.usage.cacheRead), true, 100],
		["cache write", (row) => formatTokens(row.usage.cacheWrite), true, 100],
		["cost", (row) => money(row.usage.cost.total), true, 0],
		["share", (row) => share(row.usage.cost.total), true, 0],
	];
	const shown = columns.filter((c) => width >= c[3]);
	const cells = [shown.map((c) => c[0]), ...r.rows.map((row) => shown.map((c) => c[1](row)))];
	const line = (values: Record<string, string>) => shown.map((c) => values[c[0]] ?? "");
	const subagents = r.rows.filter((row) => row.group === "subagent");
	if (subagents.length && subagents.length < r.rows.length) {
		const sum = subagents.reduce((s, row) => s + row.usage.cost.total, 0);
		cells.push(line({ who: "all subagents", cost: money(sum), share: share(sum) }));
	}
	const calls = r.calls ?? [];
	if (calls.length) {
		const list = expanded ? calls : calls.slice(0, MAX_CALLS);
		const labelWidth = Math.max(24, Math.min(48, width - 40));
		cells.push([], [`every subagent call (${calls.length})`]);
		for (const c of list) cells.push(line({ who: truncateToWidth(`${"  ".repeat(c.depth)}${c.depth ? "└ " : ""}${c.label}`, labelWidth), model: short(c.model), turns: String(c.turns || "-"), tools: String(c.tools || "-"), cost: money(c.cost), share: share(c.cost) }));
		const rest = calls.slice(list.length);
		if (rest.length) cells.push(line({ who: `… ${rest.length} more (Ctrl+O)`, cost: money(rest.reduce((s, c) => s + c.cost, 0)) }));
	}
	const earlier = r.sessionCost - total;
	if (r.scope === "request" && earlier > 0.0005) {
		cells.push([], line({ who: "this request", cost: money(total) }), line({ who: "earlier requests (/cost)", cost: money(earlier) }), line({ who: "session = footer", cost: money(r.sessionCost) }));
	}
	const title = (row: string[]) => row.length < shown.length; // spans the table, does not widen a column
	const widths = shown.map((_, i) => Math.max(...cells.filter((row) => !title(row)).map((row) => visibleWidth(row[i]))));
	const table = cells.map((row) => title(row) ? (row[0] ?? "") : row.map((cell, i) => pad(cell, widths[i], shown[i][2])).join("  ").trimEnd());
	const split = TOKEN_KINDS.filter((k) => r.total.cost[k] > 0)
		.map((k) => `${KIND_LABEL[k]} ${money(r.total.cost[k])}`)
		.join(" · ");
	return { head, table, split };
}

// ── registration (top-level session only) ────────────────────────────────────────

export function registerCosts(pi: ExtensionAPI, collect: () => void) {
	let startedAt: number | undefined;

	pi.registerEntryRenderer(REPORT_TYPE, (entry, { expanded }, theme) => {
		const report = entry.data as CostReport;
		let cache: { width: number; lines: string[] } | undefined;
		return {
			render(width: number) {
				if (cache?.width === width) return cache.lines;
				const { head, table, split } = reportLines(report, width - 2, expanded);
				const lines = [theme.fg("accent", head), ...table.map((l, i) => (i === 0 ? theme.fg("dim", l) : theme.fg("muted", l))), ...(split ? [theme.fg("dim", split)] : [])];
				cache = { width, lines: ["", ...lines.map((l) => truncateToWidth(` ${l}`, width))] };
				return cache.lines;
			},
			invalidate() {
				cache = undefined;
			},
		};
	});

	const report = (ctx: ExtensionContext, scope: CostReport["scope"], durationMs?: number): boolean => {
		collect();
		const entries = ctx.sessionManager.getEntries() as Entry[];
		const session = summarize(entries);
		const part = scope === "session" ? entries : sinceLastReport(entries);
		const { rows, total } = scope === "session" ? session : summarize(part);
		if (!rows.length) return false;
		pi.appendEntry<CostReport>(REPORT_TYPE, { scope, rows, calls: callTree(part), total, sessionCost: session.total.cost.total, durationMs });
		return true;
	};

	pi.on("agent_start", async () => {
		startedAt ??= Date.now(); // retries and follow-ups start again within the same request
	});
	pi.on("agent_settled", async (_event, ctx) => {
		const durationMs = startedAt === undefined ? undefined : Date.now() - startedAt;
		startedAt = undefined;
		if (process.env.PI_COST === "0" || !ctx.hasUI) return;
		report(ctx, "request", durationMs);
	});
	pi.on("session_start", async () => {
		startedAt = undefined;
	});

	pi.registerCommand("cost", {
		description: "What this session cost so far: per role and model, subagents included",
		async handler(_args, ctx) {
			if (!report(ctx, "session")) ctx.ui.notify("Nothing was spent in this session yet.", "info");
		},
	});
}
