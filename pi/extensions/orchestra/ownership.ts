/**
 * File ownership for parallel workers.
 *
 * A pattern is relative to the task's working directory:
 *   src/auth/session.ts     that file (or, if it is a folder, everything under it)
 *   src/auth/               everything under src/auth
 *   src/**\/*.test.ts        glob (* = within a folder, ** = any depth, ? = one char, {a,b} = alternatives)
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const GLOB_CHARS = /[*?[{]/;

export function normalizePattern(pattern: string): string {
	let p = pattern.trim().replace(/\\/g, "/");
	if (p.startsWith("@")) p = p.slice(1);
	while (p.startsWith("./")) p = p.slice(2);
	return p.replace(/\/{2,}/g, "/");
}

/** normalizePattern, with absolute paths made relative to the task's working directory. */
export function ownedPattern(cwd: string, pattern: string): string {
	const p = normalizePattern(pattern);
	if (!path.isAbsolute(p)) return p;
	const trailing = p.endsWith("/") ? "/" : "";
	return (path.relative(cwd, p).split(path.sep).join("/") || ".") + trailing;
}

/** Deepest directory that contains all of `dirs`. */
export function commonAncestor(dirs: string[]): string {
	const split = dirs.map((d) => path.resolve(d).split(path.sep));
	let n = split[0]?.length ?? 0;
	for (const parts of split.slice(1)) {
		let i = 0;
		while (i < n && i < parts.length && parts[i] === split[0][i]) i++;
		n = i;
	}
	return split[0]?.slice(0, n).join(path.sep) || path.sep;
}

/** Re-express patterns written relative to `cwd` relative to `base` (an ancestor of cwd). */
export function rebasePatterns(base: string, cwd: string, patterns: string[]): string[] {
	const prefix = path.relative(base, cwd).split(path.sep).join("/");
	return prefix ? patterns.map((p) => (p === "." ? prefix : `${prefix}/${p}`)) : patterns;
}

export function globToRegExp(glob: string): RegExp {
	let re = "^";
	for (let i = 0; i < glob.length; i++) {
		const c = glob[i];
		if (c === "*") {
			if (glob[i + 1] === "*") {
				const slash = glob[i + 2] === "/";
				re += slash ? "(?:.*/)?" : ".*";
				i += slash ? 2 : 1;
			} else {
				re += "[^/]*";
			}
		} else if (c === "?") {
			re += "[^/]";
		} else if (c === "{") {
			const end = glob.indexOf("}", i);
			if (end === -1) {
				re += "\\{";
				continue;
			}
			const alts = glob.slice(i + 1, end).split(",").map((a) => a.replace(/[.+^${}()|[\]\\*?]/g, "\\$&"));
			re += `(?:${alts.join("|")})`;
			i = end;
		} else if (c === "[") {
			const end = glob.indexOf("]", i);
			if (end === -1) {
				re += "\\[";
				continue;
			}
			re += glob.slice(i, end + 1);
			i = end;
		} else {
			re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
		}
	}
	return new RegExp(`${re}$`);
}

/** Does a cwd-relative POSIX path fall under the pattern? */
export function matchesPattern(rel: string, pattern: string): boolean {
	const p = normalizePattern(pattern);
	if (!p || p === "." || p === "**" || p === "**/*") return p !== "";
	if (p.endsWith("/")) {
		const dir = p.slice(0, -1);
		return rel === dir || rel.startsWith(p);
	}
	if (!GLOB_CHARS.test(p)) return rel === p || rel.startsWith(`${p}/`);
	return globToRegExp(p).test(rel);
}

export const matchesAny = (rel: string, patterns: string[]) => patterns.some((p) => matchesPattern(rel, p));

/** Path of `file` relative to `cwd` in POSIX form, or undefined if outside. */
export function relativeInside(cwd: string, file: string): string | undefined {
	const rel = path.relative(cwd, path.resolve(cwd, file)).split(path.sep).join("/");
	if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return rel === "" ? "." : undefined;
	return rel;
}

/** The part of a pattern before its first glob character, as a path. */
export function staticPrefix(p: string): string {
	const idx = p.search(GLOB_CHARS);
	if (idx === -1) return p.replace(/\/$/, "");
	const head = p.slice(0, idx);
	return head.includes("/") ? head.slice(0, head.lastIndexOf("/")) : "";
}

const nested = (a: string, b: string) => a === b || a === "" || b === "" || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

/** Can two patterns ever own the same file? Conservative for literals, exact for existing files. */
function patternsOverlap(a: string, b: string): boolean {
	const pa = normalizePattern(a);
	const pb = normalizePattern(b);
	const ga = GLOB_CHARS.test(pa);
	const gb = GLOB_CHARS.test(pb);
	if (!ga && !gb) return nested(pa.replace(/\/$/, ""), pb.replace(/\/$/, ""));
	if (ga && gb) return false; // decided by the concrete file check
	const [lit, glob] = ga ? [pb.replace(/\/$/, ""), pa] : [pa.replace(/\/$/, ""), pb];
	if (globToRegExp(glob).test(lit)) return true;
	const prefix = staticPrefix(glob);
	return prefix === lit || prefix.startsWith(`${lit}/`);
}

export interface OwnedTask {
	label: string;
	owns: string[];
}

/** Lists conflicts between the ownership sets of different tasks. */
export function findOverlaps(tasks: OwnedTask[], projectFiles: string[] | undefined): string[] {
	const conflicts: string[] = [];
	for (let i = 0; i < tasks.length; i++) {
		for (let j = i + 1; j < tasks.length; j++) {
			const a = tasks[i];
			const b = tasks[j];
			const reasons = new Set<string>();
			for (const pa of a.owns) for (const pb of b.owns) if (patternsOverlap(pa, pb)) reasons.add(`"${pa}" ↔ "${pb}"`);
			if (projectFiles) {
				const shared = projectFiles.filter((f) => matchesAny(f, a.owns) && matchesAny(f, b.owns));
				if (shared.length) reasons.add(`both own ${shared.slice(0, 5).join(", ")}${shared.length > 5 ? ` (+${shared.length - 5})` : ""}`);
			}
			if (reasons.size) conflicts.push(`${a.label} and ${b.label}: ${[...reasons].slice(0, 4).join("; ")}`);
		}
	}
	return conflicts;
}

/** Tracked + untracked (not ignored) files, relative to cwd. Undefined outside git. */
export async function listProjectFiles(pi: ExtensionAPI, cwd: string): Promise<string[] | undefined> {
	const res = await pi.exec("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd, timeout: 20_000 });
	if (res.code !== 0) return undefined;
	return res.stdout.split("\0").filter(Boolean).slice(0, 200_000);
}

/** Content hashes of every dirty/untracked file in the repo (absolute path → hash). */
export async function gitSnapshot(pi: ExtensionAPI, cwd: string): Promise<Map<string, string> | undefined> {
	const top = await pi.exec("git", ["rev-parse", "--show-toplevel"], { cwd, timeout: 5_000 });
	if (top.code !== 0) return undefined;
	const root = top.stdout.trim();
	const st = await pi.exec("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], { cwd, timeout: 30_000 });
	if (st.code !== 0) return undefined;
	const snapshot = new Map<string, string>();
	const parts = st.stdout.split("\0");
	for (let i = 0; i < parts.length; i++) {
		const entry = parts[i];
		if (entry.length < 4) continue;
		const status = entry.slice(0, 2);
		const file = path.join(root, entry.slice(3));
		if (status.startsWith("R") || status.startsWith("C")) {
			i++; // the "from" path: a rename removed it
			if (status.startsWith("R")) snapshot.set(path.join(root, parts[i]), "<deleted>");
		}
		try {
			const stat = fs.statSync(file);
			snapshot.set(file, stat.isFile() ? createHash("sha1").update(fs.readFileSync(file)).digest("hex") : "dir");
		} catch {
			snapshot.set(file, "<deleted>");
		}
	}
	return snapshot;
}

/** gitSnapshot of several working directories, merged (absolute paths; repos may repeat). */
export async function gitSnapshots(pi: ExtensionAPI, cwds: string[]): Promise<Map<string, string> | undefined> {
	let merged: Map<string, string> | undefined;
	for (const cwd of new Set(cwds)) {
		const snap = await gitSnapshot(pi, cwd);
		if (!snap) continue;
		merged ??= new Map();
		for (const [file, hash] of snap) merged.set(file, hash);
	}
	return merged;
}

/** Absolute paths whose content differs between two snapshots. */
export function changedFiles(before: Map<string, string>, after: Map<string, string>): string[] {
	const changed = new Set<string>();
	for (const [file, hash] of after) if (before.get(file) !== hash) changed.add(file);
	for (const file of before.keys()) if (!after.has(file)) changed.add(file);
	return [...changed].sort();
}
