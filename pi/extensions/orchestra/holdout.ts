/**
 * Discovery: the holdout stays locked until an experiment has chosen its variant.
 *
 * discovery/data/holdout/ holds every holdout row. The roles that invent and test ideas cannot see
 * it: their shell gets an empty folder (sandbox.ts) and no network (public data could be downloaded
 * again), and the file tools refuse it. An experimenter opens it for its own idea with
 * release_holdout, after writing the validation numbers and the chosen variant to
 * experiments/<id>/validation.md. The release is logged in discovery/holdout.log and the
 * experiment's files are copied to discovery/releases/<id>/, so the auditor can diff what changed later.
 *
 * The log is a file, not flow state: it works the same in /rpi and in a standalone discovery.
 * Like the sandbox it stops mistakes and temptation, not a program that attacks it.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { loadConfig } from "./config.ts";
import { keyValue } from "./discovery.ts";
import { matchesAny, normalizePattern, relativeInside, staticPrefix } from "./ownership.ts";
import { type ChildIdentity, readIdentity } from "./shared.ts";

/** Roles whose work is biased by a look at the holdout. The data worker and the auditors need it. */
const BLIND = ["experimenter", "screener", "strategist", "red-team", "gatherer", "ideator-deepseek", "ideator-gemini"];
const SNAPSHOT_MAX = 1 << 20; // bigger files are outputs, not code
const SNAPSHOT_SKIP = new Set(["node_modules", ".venv", "venv", "__pycache__", "target", ".git"]);

export type Release = { at: string; validation: string; sandbox: string };
const LOG = "holdout.log";
export const hasHoldout = (dir: string) => fs.existsSync(path.join(dir, "data", "holdout"));
const sha256 = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const validationFile = (dir: string, id: string) => path.join(dir, "experiments", id, "validation.md");

/** holdout.log: "<id>  <UTC time>  <sha256 of validation.md>  sandbox|no-sandbox" per line. */
export function releases(dir: string): Map<string, Release> {
	const out = new Map<string, Release>();
	const file = path.join(dir, LOG);
	if (!fs.existsSync(file)) return out;
	for (const line of fs.readFileSync(file, "utf8").split("\n")) {
		const [id, at, validation, sandbox] = line.split(/\s+/);
		if (id && validation && !out.has(id)) out.set(id, { at, validation, sandbox });
	}
	return out;
}

/** Written by release_holdout itself, not by the task that called it (for the ownership check). */
export function isReleaseFile(file: string): boolean {
	const m = file.match(/^(.+)\/(?:holdout\.log|releases\/([^/]+)\/.+)$/);
	return !!m && hasHoldout(m[1]) && (m[2] === undefined || releases(m[1]).has(m[2]));
}

/** Results that used the holdout without a release, or changed their choice after it. */
export function holdoutProblems(dir: string, id: string, verdict: string | undefined): string[] {
	if (!hasHoldout(dir)) return [];
	const r = releases(dir).get(id);
	if (!r) {
		if (verdict === "pass") return [`${id} passed without a logged release of the holdout (experimenter: release_holdout) - a pass needs a holdout result`];
		const p = keyValue(path.join(dir, `results-${id}.md`), "p-value");
		return p !== undefined && p.toLowerCase() !== "n/a" ? [`results-${id}.md has a p-value, but the holdout was never released for ${id}: "p-value: n/a" (it counts as a failed test)`] : [];
	}
	const file = validationFile(dir, id);
	return fs.existsSync(file) && sha256(file) === r.validation ? [] : [`experiments/${id}/validation.md changed after the holdout was released - the variant is chosen before; restore it (releases/${id}/validation.md)`];
}

/** Discovery folders of a project with a separate holdout. */
function discoveries(cwd: string, artifactsDir: string): string[] {
	const list = (dir: string, sub: string) => {
		try {
			return fs.readdirSync(path.join(cwd, artifactsDir, dir)).map((d) => path.join(cwd, artifactsDir, dir, d, sub));
		} catch {
			return [];
		}
	};
	return [...list("rpi", "discovery"), ...list("discovery", "")].filter(hasHoldout).map((d) => fs.realpathSync(d));
}

export interface Lock {
	/** Holdout folders this task must not see now. */
	hidden: string[];
	/** An experiment is running that must not download the holdout either. */
	offline: boolean;
}

export function holdoutLock(cwd: string, artifactsDir: string, identity: Pick<ChildIdentity, "role" | "owns">): Lock {
	const lock: Lock = { hidden: [], offline: false };
	const blind = BLIND.includes(identity.role ?? "");
	const owned = (identity.owns ?? []).map((p) => {
		const abs = path.resolve(fs.realpathSync(cwd), staticPrefix(normalizePattern(p)));
		return fs.existsSync(abs) ? fs.realpathSync(abs) : abs;
	});
	for (const dir of discoveries(cwd, artifactsDir)) {
		const own = owned.map((p) => relativeInside(path.join(dir, "experiments"), p)).filter((r) => r !== undefined && r !== "." && r !== "") as string[];
		if (!blind && !own.length) continue;
		const open = releases(dir);
		if (own.length && own.every((r) => open.has(r.split("/")[0]))) continue;
		lock.hidden.push(path.join(dir, "data", "holdout"));
		if (own.length || identity.role === "experimenter") lock.offline = true;
	}
	return lock;
}

/** Copies the experiment's scripts and notes, for the auditor's diff. */
function snapshot(from: string, to: string) {
	fs.cpSync(from, to, {
		recursive: true,
		filter: (src) => {
			const st = fs.lstatSync(src);
			return st.isDirectory() ? !SNAPSHOT_SKIP.has(path.basename(src)) : st.isFile() && st.size <= SNAPSHOT_MAX;
		},
	});
}

/** Opens the holdout for one idea, or says what is missing. */
export function release(dir: string, id: string, sandboxed: boolean): string[] {
	const log = releases(dir);
	const problems: string[] = [];
	const lock = path.join(dir, "prereg.lock");
	if (!fs.existsSync(lock) || !fs.readFileSync(lock, "utf8").includes(`  prereg-${id}.md  `)) problems.push(`prereg-${id}.md is not locked`);
	const base = (x: string) => x.replace(/v\d+$/, "");
	const earlier = [...log.keys()].find((x) => x !== id && base(x) === base(id));
	if (earlier) problems.push(`the holdout was already used for ${earlier}, an earlier version of this idea: a second look is no longer a test. Verdict: kill, or test on new data`);
	const file = validationFile(dir, id);
	if (!fs.existsSync(file) || fs.statSync(file).size < 100) problems.push(`write experiments/${id}/validation.md first: the validation numbers of every variant`);
	else if (!keyValue(file, "Chosen variant")) problems.push(`experiments/${id}/validation.md needs the line "Chosen variant: <name>"`);
	if (problems.length) return problems;
	const copy = path.join(dir, "releases", id);
	fs.rmSync(copy, { recursive: true, force: true }); // left by a release that failed half-way
	snapshot(path.join(dir, "experiments", id), copy);
	fs.appendFileSync(path.join(dir, LOG), `${id}  ${new Date().toISOString().replace(/\.\d+Z$/, "Z")}  ${sha256(file)}  ${sandboxed ? "sandbox" : "no-sandbox"}\n`);
	return [];
}

/** Child side: the guard for the file tools, and release_holdout for experimenters. */
export function registerHoldout(pi: ExtensionAPI, sandboxed: () => boolean) {
	const identity = readIdentity();
	if (identity.depth === 0) return;
	const artifacts = (ctx: { cwd: string; isProjectTrusted(): boolean }) => loadConfig(ctx.cwd, ctx.isProjectTrusted()).artifactsDir;

	pi.on("tool_call", async (event, ctx) => {
		if (!["read", "grep", "find", "ls"].includes(event.toolName)) return;
		const { hidden } = holdoutLock(ctx.cwd, artifacts(ctx), identity);
		if (!hidden.length) return;
		const input = event.input as { path?: unknown };
		const abs = path.resolve(ctx.cwd, typeof input.path === "string" ? input.path.replace(/^@/, "") : ".");
		const target = fs.existsSync(abs) ? fs.realpathSync(abs) : abs;
		const inside = hidden.some((h) => relativeInside(h, target) !== undefined);
		const above = event.toolName === "grep" && hidden.some((h) => relativeInside(target, h) !== undefined);
		if (inside) return { block: true, reason: "The holdout is locked: a result counts only if nobody looked at this data before. An experimenter opens it with release_holdout after choosing its variant on validation." };
		if (above) return { block: true, reason: "This folder contains the locked holdout. Search a narrower path." };
	});

	if (identity.role !== "experimenter") return;
	pi.registerTool({
		name: "release_holdout",
		label: "Release holdout",
		description:
			"Open data/holdout/ for your idea, once, for the final test. Needs experiments/<id>/validation.md with the validation numbers of every variant and the line \"Chosen variant: <name>\". Your files are recorded at that moment: afterwards run the chosen variant on the holdout and change neither the code nor validation.md.",
		promptSnippet: "Open the locked holdout for your idea after choosing the variant on validation",
		parameters: Type.Object({ id: Type.String({ description: "Idea id, e.g. I-03" }) }),
		async execute(_callId, params, _signal, _onUpdate, ctx) {
			const reply = (text: string, isError = false) => {
				if (isError) throw new Error(text);
				return { content: [{ type: "text" as const, text }], details: {} };
			};
			const id = params.id.trim();
			if (!/^[\w.-]+$/.test(id) || /^\.+$/.test(id)) return reply("An id is letters, digits, . _ -", true);
			const mine = discoveries(ctx.cwd, artifacts(ctx)).filter((dir) => {
				const rel = relativeInside(fs.realpathSync(ctx.cwd), path.join(dir, "experiments", id, "validation.md"));
				return rel !== undefined && matchesAny(rel, identity.owns ?? []);
			});
			if (mine.length !== 1) return reply(`No discovery with a separate holdout (data/holdout/) where you own experiments/${id}/. If the data card says "Holdout: none", there is nothing to release; otherwise ask_parent.`, true);
			const [dir] = mine;
			if (releases(dir).has(id)) return reply(`The holdout is already open for ${id}: ${path.join(dir, "data", "holdout")}`);
			const problems = release(dir, id, sandboxed());
			if (problems.length) return reply(`Not released:\n- ${problems.join("\n- ")}`, true);
			return reply(`Released for ${id} and logged: ${path.join(dir, "data", "holdout")} is readable now. Run the chosen variant on it once; code and validation.md stay as they are.`);
		},
	});
}
