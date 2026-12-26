#!/usr/bin/env node
// multiple-testing.mjs - how much of a discovery result could be luck, given everything that was tried?
//
//   multiple-testing.mjs <dir> [--alpha 0.05]     table (markdown) over every results-<id>.md, all rounds
//
// Reads "Verdict:", "Variants tried:" and "p-value:" from each results file.
// - Corrected p (decides): Holm's method over the ideas. Variants are chosen on validation and each
//   idea meets the holdout once, so the ideas are the family of tests on the holdout.
// - Strict p (context): Bonferroni over every variant of every idea. It is the right number if the
//   holdout was not really untouched, e.g. looked at while choosing variants.
// A killed idea without a p-value counts as a test with p = 1. rpi.ts uses analyze() for its rails.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const value = (text, key) => text.match(new RegExp(`^\\**${key}\\**:[\\s*\`]*([^\\s*\`]+)`, "im"))?.[1].replace(/\.+$/, "");

/**
 * @param {string} dir
 * @returns {{ ideas: { id: string, verdict?: string, variants: number, p?: number, corrected?: number, strict?: number }[], variants: number, problems: string[] }}
 */
export function analyze(dir) {
	const problems = [];
	const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^results-.+\.md$/.test(f)).sort() : [];
	const ideas = files.map((f) => {
		const text = fs.readFileSync(path.join(dir, f), "utf8");
		const verdict = value(text, "Verdict")?.toLowerCase().replace(/\.+$/, "");
		const variants = Number(value(text, "Variants tried"));
		if (!Number.isInteger(variants) || variants < 1) problems.push(`${f} needs a "Variants tried: <number>" line (every variant that was run, at least 1)`);
		const raw = value(text, "p-value")?.toLowerCase();
		const p = raw === undefined || raw === "n/a" ? undefined : Number(raw);
		if (p !== undefined && !(p >= 0 && p <= 1)) problems.push(`${f}: "p-value: ${raw}" is not a number between 0 and 1 (or n/a)`);
		else if (raw === undefined && verdict === "pass") problems.push(`${f} passed but has no "p-value: <number>" line (holdout, against the baseline; or n/a with the reason)`);
		return { id: f.slice("results-".length, -".md".length), verdict, variants: variants >= 1 ? variants : 1, p: p >= 0 && p <= 1 ? p : undefined };
	});
	const variants = ideas.reduce((sum, i) => sum + i.variants, 0);
	let floor = 0; // Holm: a larger p never gets a smaller corrected value
	const tested = ideas.filter((i) => i.p !== undefined).sort((a, b) => a.p - b.p);
	tested.forEach((idea, rank) => {
		floor = Math.max(floor, Math.min(1, idea.p * (ideas.length - rank)));
		idea.corrected = floor;
		idea.strict = Math.min(1, idea.p * variants);
	});
	return { ideas, variants, problems };
}

export const formatP = (p) => (p === undefined ? "n/a" : p === 0 ? "0" : p < 0.0001 ? p.toExponential(1) : String(Number(p.toPrecision(3))));

/** @param {ReturnType<typeof analyze>} r @param {number} alpha */
export function report(r, alpha) {
	const verdict = (i) => (i.corrected === undefined ? "-" : i.corrected > alpha ? "**no**" : i.strict > alpha ? "yes, if the holdout was untouched" : "yes, also by the strict count");
	return [
		`# Significance after counting every test`,
		"",
		`${r.ideas.length} ideas tested in all rounds, ${r.variants} variants. Significant below ${alpha}.`,
		"",
		"| Idea | Verdict | Variants | p (holdout) | Corrected p | Strict p | Significant |",
		"|---|---|---|---|---|---|---|",
		...[...r.ideas].sort((a, b) => (a.corrected ?? 2) - (b.corrected ?? 2)).map((i) => `| ${i.id} | ${i.verdict ?? "?"} | ${i.variants} | ${formatP(i.p)} | ${formatP(i.corrected)} | ${formatP(i.strict)} | ${verdict(i)} |`),
		"",
		"Corrected p: Holm over the ideas. Strict p: p x all variants.",
		...(r.problems.length ? ["", "Problems:", ...r.problems.map((p) => `- ${p}`)] : []),
	].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
	const args = process.argv.slice(2);
	const at = args.indexOf("--alpha");
	const alpha = at >= 0 ? Number(args.splice(at, 2)[1]) : 0.05;
	if (args.length !== 1 || !(alpha > 0 && alpha < 1) || !fs.existsSync(args[0])) {
		console.error("usage: multiple-testing.mjs <discovery dir> [--alpha 0.05]");
		process.exit(2);
	}
	const r = analyze(args[0]);
	console.log(report(r, alpha));
	process.exitCode = r.problems.length ? 1 : 0;
}
