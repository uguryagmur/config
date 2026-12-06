/**
 * /agents - browse the reports of finished subagents without scrolling the transcript.
 *
 * Every subagent's report is saved as markdown (subagent.ts): inside an /rpi run in
 * <run>/agents/, otherwise in ~/.pi/agent/orchestra/reports/<day>/. This command lists the
 * newest ones and opens a pager with vim keys. Shortcut: alt+a.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { loadConfig } from "./config.ts";
import { listRuns } from "./rpi.ts";
import { reportsRoot } from "./subagent.ts";

export interface ReportFile {
	file: string;
	mtime: number;
	label: string;
	status?: string;
	model?: string;
	cost?: number;
	role?: string;
	tps?: number;
}

function readMeta(file: string): ReportFile | undefined {
	let head = "";
	try {
		const fd = fs.openSync(file, "r");
		const buf = Buffer.alloc(4096);
		const n = fs.readSync(fd, buf, 0, buf.length, 0);
		fs.closeSync(fd);
		head = buf.subarray(0, n).toString("utf8");
	} catch {
		return undefined;
	}
	const mtime = fs.statSync(file).mtimeMs;
	const meta = head.match(/^<!-- orchestra-report (\{.*\}) -->/);
	if (meta) {
		try {
			const m = JSON.parse(meta[1]);
			return { file, mtime, label: String(m.label ?? path.basename(file)), status: m.status, model: m.model, cost: m.cost, role: m.role, tps: typeof m.tps === "number" ? m.tps : undefined };
		} catch {}
	}
	// Reports written before the header existed: "# <label>" on the first line.
	return { file, mtime, label: head.match(/^# (.+)$/m)?.[1] ?? path.basename(file, ".md") };
}

/** Report files of the active run, the project's recent runs and the last week outside runs, newest first. */
export function findReports(ctx: ExtensionContext, activeRunDir: string | undefined, limit = 80): ReportFile[] {
	const dirs = new Set<string>();
	if (activeRunDir) dirs.add(path.join(activeRunDir, "agents"));
	try {
		for (const run of listRuns(ctx.cwd, loadConfig(ctx.cwd, ctx.isProjectTrusted())).slice(0, 3)) dirs.add(path.join(run.runDir, "agents"));
	} catch {}
	try {
		const days = fs.readdirSync(reportsRoot()).filter((d) => /^\d{8}$/.test(d)).sort().reverse().slice(0, 7);
		for (const d of days) dirs.add(path.join(reportsRoot(), d));
	} catch {}
	const out: ReportFile[] = [];
	for (const dir of dirs) {
		let files: string[] = [];
		try {
			files = fs.readdirSync(dir).filter((f) => f.endsWith(".md"));
		} catch {
			continue;
		}
		for (const f of files) {
			const r = readMeta(path.join(dir, f));
			if (r) out.push(r);
		}
	}
	return out.sort((a, b) => b.mtime - a.mtime).slice(0, limit);
}

const icon = (s?: string) => (s === "completed" ? "✓" : s === "failed" ? "✗" : s === "aborted" ? "⊘" : "·");
function age(ms: number): string {
	const m = Math.round((Date.now() - ms) / 60000);
	return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

/** Scrollable viewer; n / p switch to the next / previous report of the list. Resolves when closed. */
async function page(ctx: ExtensionContext, reports: ReportFile[], start: number): Promise<void> {
	let index = start;
	await ctx.ui.custom<void>((tui, theme, _keys, done) => {
		let top = 0;
		let cache: { width: number; index: number; lines: string[] } | undefined;
		const load = (width: number) => {
			if (cache && cache.width === width && cache.index === index) return cache.lines;
			let text: string;
			try {
				text = fs.readFileSync(reports[index].file, "utf8").replace(/^<!-- orchestra-report .* -->\n/, "");
			} catch (e) {
				text = `(cannot read ${reports[index].file}: ${e instanceof Error ? e.message : e})`;
			}
			const lines = text.split("\n").flatMap((line) => {
				const styled = /^#{1,3} /.test(line) ? theme.bold(theme.fg("accent", line)) : line.startsWith("- **") ? theme.fg("muted", line) : line;
				return line ? wrapTextWithAnsi(styled, Math.max(20, width)) : [""];
			});
			cache = { width, index, lines };
			return lines;
		};
		const height = () => Math.max(6, (tui.terminal?.rows ?? 30) - 6);
		let lastWidth = 80;
		const maxTop = () => Math.max(0, load(lastWidth).length - height());
		const move = (to: number) => {
			top = Math.min(Math.max(0, to), maxTop());
			tui.requestRender();
		};
		const reportStart = () => Math.max(0, load(lastWidth).findIndex((l) => l.includes("## Report")));
		return {
			render(width: number): string[] {
				lastWidth = width;
				const lines = load(width);
				const h = height();
				top = Math.min(top, Math.max(0, lines.length - h));
				const view = lines.slice(top, top + h);
				while (view.length < h) view.push(theme.fg("dim", "~"));
				const r = reports[index];
				const where = `${index + 1}/${reports.length} ${path.basename(r.file)} · lines ${top + 1}-${Math.min(top + h, lines.length)}/${lines.length}`;
				const help = "j/k line · ctrl+d/u half page · space/b page · g/G top/end · r report · n/p next/prev report · q close";
				return [...view.map((l) => truncateToWidth(l, width)), truncateToWidth(theme.fg("accent", where), width), truncateToWidth(theme.fg("dim", help), width)];
			},
			handleInput(data: string): void {
				const h = height();
				if (data === "q" || matchesKey(data, "escape")) return done();
				if (data === "j" || matchesKey(data, "down")) return move(top + 1);
				if (data === "k" || matchesKey(data, "up")) return move(top - 1);
				if (matchesKey(data, "ctrl+d")) return move(top + Math.floor(h / 2));
				if (matchesKey(data, "ctrl+u")) return move(top - Math.floor(h / 2));
				if (data === " " || data === "f" || matchesKey(data, "pageDown") || matchesKey(data, "ctrl+f")) return move(top + h - 1);
				if (data === "b" || matchesKey(data, "pageUp") || matchesKey(data, "ctrl+b")) return move(top - h + 1);
				if (data === "g" || matchesKey(data, "home")) return move(0);
				if (data === "G" || matchesKey(data, "end")) return move(Number.MAX_SAFE_INTEGER);
				if (data === "r") return move(reportStart());
				if (data === "n" || data === "p") {
					const next = index + (data === "n" ? 1 : -1);
					if (next < 0 || next >= reports.length) return;
					index = next;
					top = 0;
					tui.requestRender();
				}
			},
			invalidate() {
				cache = undefined;
			},
		};
	});
}

export async function openReports(ctx: ExtensionContext, activeRunDir: string | undefined, arg = "") {
	if (!ctx.hasUI) return;
	const reports = findReports(ctx, activeRunDir);
	if (!reports.length) {
		ctx.ui.notify("No subagent reports yet. They are saved when a subagent batch finishes (in <run>/agents/ during /rpi, else ~/.pi/agent/orchestra/reports/).", "info");
		return;
	}
	if (arg === "last") return page(ctx, reports, 0);
	const options = reports.map(
		(r, i) =>
			`${String(i + 1).padStart(2)}. ${icon(r.status)} ${age(r.mtime).padStart(3)}  ${r.label}${r.model ? `  · ${r.model.replace(/^[^/]+\//, "")}` : ""}${r.cost !== undefined ? `  · $${r.cost.toFixed(3)}` : ""}${r.tps !== undefined ? `  · ${r.tps} tok/s` : ""}`,
	);
	const pick = await ctx.ui.select("Subagent reports (newest first) - Enter opens, Esc closes", options);
	if (!pick) return;
	const index = options.indexOf(pick);
	if (index >= 0) await page(ctx, reports, index);
}

export function registerReports(pi: ExtensionAPI, runDir: (ctx: ExtensionContext) => string | undefined) {
	pi.registerCommand("agents", {
		description: "Browse subagent reports (task, model, cost, full report) in a pager: /agents, /agents last",
		getArgumentCompletions(prefix) {
			return "last".startsWith(prefix.trim()) ? [{ value: "last", label: "last" }] : null;
		},
		async handler(args, ctx) {
			await openReports(ctx, runDir(ctx), args.trim());
		},
	});
	pi.registerShortcut("alt+a", {
		description: "Browse subagent reports (/agents)",
		handler: async (ctx) => {
			await openReports(ctx, runDir(ctx));
		},
	});
}
