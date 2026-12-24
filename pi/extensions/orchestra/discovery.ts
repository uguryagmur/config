/**
 * Checks for discovery runs that need more than a glance at a file: the shared data set and the
 * significance of the chosen idea after counting every test (multiple-testing.mjs).
 *
 * All experiments of a run load one data set, built once and audited once, so results are
 * comparable and a data bug is found in one place. discovery/data/ holds CARD.md, the loader and
 * the data files; SHA256SUMS lists them (`sha256sum` format, paths relative to data/). The hashes are
 * recorded when the first preregistration is locked: later rounds may add files, not change them.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { pipeline } from "node:stream/promises";
import { analyze, formatP } from "../../skills/idea-discovery/scripts/multiple-testing.mjs";

/** First "<Key>: value" line (start of line, case-insensitive), as written. */
export function keyValue(file: string, key: string): string | undefined {
	try {
		const m = fs.readFileSync(file, "utf8").match(new RegExp(`^\\**${key}\\**:[\\s*\`]*([\\w./-]+)`, "im"));
		return m?.[1].replace(/\.+$/, "");
	} catch {
		return undefined;
	}
}
/** keyValue in lower case, for verdict lines. */
export const keyLine = (file: string, key: string) => keyValue(file, key)?.toLowerCase();

async function hashFile(file: string): Promise<string> {
	const hash = createHash("sha256");
	await pipeline(fs.createReadStream(file), hash); // streamed: data files can be large
	return hash.digest("hex");
}

export type DataLock = { at: string; sums: Record<string, string> };

/** Locked data files that were changed or deleted since. */
export async function dataChanges(dir: string, lock: DataLock | undefined): Promise<string[]> {
	const changed: string[] = [];
	for (const [file, sum] of Object.entries(lock?.sums ?? {})) {
		const full = path.join(dir, "data", file);
		if (!fs.existsSync(full)) changed.push(`data/${file} was locked with the first preregistration but is missing`);
		else if ((await hashFile(full)) !== sum) changed.push(`data/${file} changed after it was locked - results from before and after are not comparable; restore it, or add a new file under another name`);
	}
	return changed;
}

/** Is the shared data ready for experiments? Returns what to lock, or what is missing. */
export async function checkData(dir: string, lock: DataLock | undefined): Promise<{ problems: string[]; sums: Record<string, string> }> {
	const card = path.join(dir, "data", "CARD.md");
	const kind = keyLine(card, "Data");
	const fail = (...problems: string[]) => ({ problems, sums: {} });
	if (kind === "none" && !Object.keys(lock?.sums ?? {}).length) {
		return fs.statSync(card).size > 100 ? { problems: [], sums: {} } : fail('data/CARD.md says "Data: none" without the reason why the experiments need no shared data');
	}
	if (kind !== "shared") return fail('build the shared data first: discovery/data/CARD.md needs a "Data: shared" line (or "Data: none" and why); template in skills/idea-discovery/references/templates.md');
	const problems = await dataChanges(dir, lock);
	const sums: Record<string, string> = {};
	const list = path.join(dir, "data", "SHA256SUMS");
	for (const line of fs.existsSync(list) ? fs.readFileSync(list, "utf8").split("\n") : []) {
		const m = line.match(/^([0-9a-f]{64}) [ *](?:\.\/)?(.+)$/);
		if (m) sums[m[2]] = m[1];
	}
	if (!lock) {
		// (data locked before the holdout rule existed goes on without it)
		const holdout = keyLine(card, "Holdout");
		const separate = Object.keys(sums).some((f) => f.startsWith("holdout/"));
		if (holdout !== "separate" && holdout !== "none") problems.push('data/CARD.md needs a "Holdout: separate" line, with every holdout row (raw files too) only under data/holdout/, or "Holdout: none" and why the test needs no unseen data');
		else if (holdout === "separate" && !separate) problems.push('data/CARD.md says "Holdout: separate", but SHA256SUMS lists no file under holdout/');
	}
	const loader = keyValue(card, "Loader")?.replace(/^\.\//, "");
	if (!loader) problems.push('data/CARD.md needs a "Loader: <file>" line: the one module every experiment loads the data with');
	else if (!sums[loader]) problems.push(`data/SHA256SUMS does not list the loader ${loader}`);
	if (Object.keys(sums).filter((f) => f !== loader).length === 0) problems.push("data/SHA256SUMS lists no data file (in data/: sha256sum <loader> <files> > SHA256SUMS)");
	for (const [file, sum] of Object.entries(sums)) {
		const full = path.join(dir, "data", file);
		if (!fs.existsSync(full)) problems.push(`data/${file} is listed in SHA256SUMS but missing`);
		else if (lock?.sums[file] !== sum && (await hashFile(full)) !== sum) problems.push(`data/${file} does not match SHA256SUMS`);
	}
	for (const file of Object.keys(lock?.sums ?? {})) if (!sums[file]) problems.push(`data/${file} was removed from SHA256SUMS; files already used stay listed`);
	const audit = keyLine(path.join(dir, "audit-data.md"), "Audit");
	if (audit !== "clean") problems.push(audit === "flawed" ? "audit-data.md says flawed: fix the data and have it audited again" : 'the data is not audited: audit-data.md needs an "Audit: clean" line (experiment-auditor)');
	return { problems, sums };
}

// ── significance after counting every test ─────────────────────────────────────────

/** "Alpha: 0.05" of the frame; 0.05 without one. */
export function frameAlpha(dir: string): number {
	const a = Number(keyValue(path.join(dir, "frame.md"), "Alpha"));
	return a > 0 && a < 1 ? a : 0.05;
}

/** Problems with a "go" for this idea: the corrected p must be stated correctly and be below alpha. */
export function significanceProblems(dir: string, chosen: string, alpha: number): string[] {
	const r = analyze(dir);
	const idea = r.ideas.find((i) => i.id === chosen);
	if (!idea) return []; // the missing results file is reported elsewhere
	const count = `${r.ideas.length} ideas, ${r.variants} variants tested`;
	const stated = keyLine(path.join(dir, "decision.md"), "Corrected p");
	if (idea.corrected === undefined) return stated === "n/a" ? [] : [`${chosen} has no p-value: decision.md needs "Corrected p: n/a" and must say why no test of significance applies`];
	const want = formatP(idea.corrected);
	const problems: string[] = [];
	const x = Number(stated);
	if (stated === undefined || !(Math.abs(x - idea.corrected) <= Math.max(0.0005, idea.corrected * 0.05))) problems.push(`decision.md needs the line "Corrected p: ${want}" for ${chosen}${stated === undefined ? "" : ` (it says ${stated})`} (${count}; scripts/multiple-testing.mjs)`);
	if (idea.corrected > alpha) problems.push(`${chosen} is not significant after counting every test: corrected p ${want} > ${alpha} (${count}). With so many tries a result like this is expected by luck; run another round or decide no-go`);
	return problems;
}
