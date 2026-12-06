/**
 * Shared constants, types and small helpers for the orchestra extension.
 */
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";

/** Environment variables a parent sets on each child pi process. */
export const ENV = {
	depth: "PI_ORCHESTRA_DEPTH", // 0 = top-level session, 1 = subagent, 2 = sub-subagent ...
	mode: "PI_ORCHESTRA_MODE", // "auto" | "human"
	role: "PI_ORCHESTRA_ROLE", // agent role name
	path: "PI_ORCHESTRA_PATH", // breadcrumb, e.g. "main > rpi-implementer#2"
	owns: "PI_ORCHESTRA_OWNS", // JSON string[] of path patterns this agent may modify
	runDir: "PI_ORCHESTRA_RUN_DIR", // active rpi run directory (absolute), if any
	delegate: "PI_ORCHESTRA_DELEGATE", // "1" when this agent may spawn its own subagents
	autoAnswer: "PI_ORCHESTRA_AUTO_ANSWER", // text returned by ask_parent without asking (unattended loops)
} as const;

/** Title of the RPC input dialog a child uses to send a question to its parent. */
export const ASK_MARKER = "[orchestra:ask_parent]";

export type Mode = "auto" | "human";
export const THINKING_LEVELS: ThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
	return typeof value === "string" && (THINKING_LEVELS as string[]).includes(value);
}

/** Directory of this extension (works under jiti for both ESM and CJS transforms). */
export function extensionDir(): string {
	try {
		// @ts-ignore import.meta is provided by jiti
		const url: string | undefined = import.meta?.url;
		if (url) return path.dirname(fileURLToPath(url));
	} catch {
		/* fall through */
	}
	// @ts-ignore __dirname exists in the CJS transform
	return typeof __dirname === "string" ? __dirname : process.cwd();
}

/** Root of the pi config package (…/config/pi). */
export function packageRoot(): string {
	return path.resolve(extensionDir(), "..", "..");
}

/**
 * Cards and role prompts name package files as `skills/<name>/...`; the orchestrator and its
 * subagents run in the target project, so make those paths absolute.
 */
export function withSkillPaths(text: string): string {
	const skills = path.join(packageRoot(), "skills");
	return text.replace(/(^|[\s`("'\[])(?:pi\/)?skills\/(?=[\w-]+\/)/g, (_m, pre: string) => `${pre}${skills}/`);
}

/**
 * Children load extensions from the user's settings. If this extension was only
 * loaded for this process (pi -e ...), children need it passed explicitly,
 * otherwise they would have no ask_parent / ownership guard.
 */
export function childExtensionArgs(pi: { getAllTools(): { name: string; sourceInfo?: { scope?: string } }[] }): string[] {
	const info = pi.getAllTools().find((t) => t.name === "ask_parent")?.sourceInfo;
	return info?.scope === "temporary" ? ["-e", path.join(extensionDir(), "index.ts")] : [];
}

export interface ChildIdentity {
	depth: number;
	mode: Mode | undefined;
	role: string | undefined;
	path: string;
	owns: string[] | undefined;
	runDir: string | undefined;
	delegate: boolean;
	autoAnswer: string | undefined;
}

/** Reads this process' orchestra identity from the environment. */
export function readIdentity(): ChildIdentity {
	const depth = Number.parseInt(process.env[ENV.depth] ?? "0", 10);
	const mode = process.env[ENV.mode];
	let owns: string[] | undefined;
	const rawOwns = process.env[ENV.owns];
	if (rawOwns !== undefined) {
		try {
			const parsed = JSON.parse(rawOwns);
			if (Array.isArray(parsed)) owns = parsed.filter((p): p is string => typeof p === "string");
		} catch {
			owns = [];
		}
	}
	return {
		depth: Number.isFinite(depth) && depth > 0 ? depth : 0,
		mode: mode === "auto" || mode === "human" ? mode : undefined,
		role: process.env[ENV.role] || undefined,
		path: process.env[ENV.path] || "main",
		owns,
		runDir: process.env[ENV.runDir] || undefined,
		delegate: process.env[ENV.delegate] === "1",
		autoAnswer: process.env[ENV.autoAnswer] || undefined,
	};
}

// ── Usage accounting ─────────────────────────────────────────────────────────

export interface UsageStats {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	cost: number;
	turns: number;
	contextTokens: number;
}

export const emptyUsage = (): UsageStats => ({
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	cost: 0,
	turns: 0,
	contextTokens: 0,
});

export function addUsage(total: UsageStats, add: UsageStats): UsageStats {
	return {
		input: total.input + add.input,
		output: total.output + add.output,
		cacheRead: total.cacheRead + add.cacheRead,
		cacheWrite: total.cacheWrite + add.cacheWrite,
		cost: total.cost + add.cost,
		turns: total.turns + add.turns,
		contextTokens: Math.max(total.contextTokens, add.contextTokens),
	};
}

export function subUsage(a: UsageStats, b: UsageStats): UsageStats {
	return {
		input: a.input - b.input,
		output: a.output - b.output,
		cacheRead: a.cacheRead - b.cacheRead,
		cacheWrite: a.cacheWrite - b.cacheWrite,
		cost: a.cost - b.cost,
		turns: a.turns - b.turns,
		contextTokens: a.contextTokens,
	};
}

/** Converts our stats into pi's Usage shape so nested costs count in session totals. */
export function toPiUsage(u: UsageStats) {
	return {
		input: u.input,
		output: u.output,
		cacheRead: u.cacheRead,
		cacheWrite: u.cacheWrite,
		totalTokens: u.input + u.output + u.cacheRead + u.cacheWrite,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: u.cost },
	};
}

export function formatTokens(count: number): string {
	if (count < 1000) return `${count}`;
	if (count < 10_000) return `${(count / 1000).toFixed(1)}k`;
	if (count < 1_000_000) return `${Math.round(count / 1000)}k`;
	return `${(count / 1_000_000).toFixed(1)}M`;
}

export function formatUsage(u: UsageStats, model?: string): string {
	const parts: string[] = [];
	if (u.turns) parts.push(`${u.turns} turn${u.turns > 1 ? "s" : ""}`);
	if (u.input) parts.push(`↑${formatTokens(u.input)}`);
	if (u.output) parts.push(`↓${formatTokens(u.output)}`);
	if (u.cacheRead) parts.push(`R${formatTokens(u.cacheRead)}`);
	if (u.cost) parts.push(`$${u.cost.toFixed(3)}`);
	if (model) parts.push(model);
	return parts.join(" ");
}

export function formatDuration(ms: number): string {
	const s = Math.max(0, Math.round(ms / 1000));
	if (s < 60) return `${s}s`;
	const m = Math.floor(s / 60);
	if (m < 60) return `${m}m${String(s % 60).padStart(2, "0")}s`;
	return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`;
}

/** Keeps the start of a text within a byte budget, with a notice. */
export function capText(text: string, maxBytes: number, note = ""): string {
	const bytes = Buffer.byteLength(text, "utf8");
	if (bytes <= maxBytes) return text;
	let cut = text.slice(0, maxBytes);
	while (Buffer.byteLength(cut, "utf8") > maxBytes) cut = cut.slice(0, -1);
	return `${cut}\n\n[… ${bytes - Buffer.byteLength(cut, "utf8")} bytes omitted${note ? `; ${note}` : ""}]`;
}

export function slugify(text: string, max = 40): string {
	const slug = text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, max)
		.replace(/-+$/g, "");
	return slug || "task";
}

export function timestampId(date = new Date()): string {
	const p = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
}

export function oneLine(text: string, max = 80): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
