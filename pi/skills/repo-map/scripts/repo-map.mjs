#!/usr/bin/env node
// repo-map.mjs - a compact, ranked map of a repository's definitions (after Aider's repo map).
//
//   node repo-map.mjs [--max-lines 300] [--per-file 8] [--json] [path ...]
//
// Lists tracked files (git ls-files from the repository root, whatever directory you are in;
// optional path filters relative to the current directory), finds definitions with
// per-language patterns (functions, types, classes, traits, macros, constants), ranks every
// symbol by how many OTHER files mention its name, ranks files by their symbols, and prints
// the most important definitions with their line numbers - within a line budget, so it fits
// into an agent's brief. Heuristic (regex, not a parser): good for orientation, not for proof.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
// a bad value must fail loudly: NaN silently produces nothing
const intOpt = (name, dflt) => {
	const i = args.indexOf(`--${name}`);
	if (i < 0) return dflt;
	const raw = args[i + 1];
	if (raw === undefined || !/^\d+$/.test(raw) || Number(raw) < 1) {
		console.error(`repo-map: --${name} needs a positive integer (got ${raw === undefined ? "nothing" : JSON.stringify(raw)})`);
		process.exit(2);
	}
	args.splice(i, 2);
	return Number(raw);
};
const maxLines = intOpt("max-lines", 300);
const perFile = intOpt("per-file", 8);
const asJson = args.includes("--json");
const filters = args.filter((a) => !a.startsWith("--"));

// --- definitions per language --------------------------------------------------------------
const L = {
	rust: [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+|const\s+|unsafe\s+|extern\s+"[^"]*"\s+)*fn\s+([A-Za-z_]\w*)/, /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|union|type|mod)\s+([A-Za-z_]\w*)/, /^\s*macro_rules!\s*([A-Za-z_]\w*)/, /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:const|static)\s+([A-Z_][A-Z0-9_]*)\s*:/],
	python: [/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, /^\s*class\s+([A-Za-z_]\w*)/, /^([A-Z][A-Z0-9_]+)\s*(?::[^=]*)?=/],
	c: [/^\s*(?:typedef\s+)?(?:struct|enum|union|class|namespace)\s+([A-Za-z_]\w*)\s*[:{]?/, /^\s*#\s*define\s+([A-Za-z_]\w*)/, /^(?!\s*(?:if|for|while|switch|return|else)\b)[A-Za-z_][\w:<>,\s*&]*?[\s*&]([A-Za-z_][\w:~]*)\s*\([^;]*$/, /^\s*using\s+([A-Za-z_]\w*)\s*=/],
	js: [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:declare\s+)?(?:interface|enum|const\s+enum)\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:declare\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*=/, /^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/],
	go: [/^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, /^type\s+([A-Za-z_]\w*)/],
	java: [/^\s*(?:(?:public|private|protected|static|final|abstract|sealed|data|open|internal)\s+)*(?:class|interface|enum|record|object)\s+([A-Za-z_]\w*)/, /^\s*(?:(?:public|private|protected|static|final|abstract|synchronized|override|suspend)\s+)+[\w<>\[\],\s?]+\s+([a-z]\w*)\s*\(/, /^\s*(?:override\s+)?fun\s+(?:<[^>]*>\s*)?(?:[\w.]+\.)?([A-Za-z_]\w*)\s*\(/],
	lua: [/^\s*(?:local\s+)?function\s+([\w.:]+)/, /^\s*(?:local\s+)?([A-Za-z_][\w.]*)\s*=\s*function\b/],
	shell: [/^\s*(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)\s*\{?/],
	ruby: [/^\s*def\s+(?:self\.)?([A-Za-z_]\w*[?!]?)/, /^\s*(?:class|module)\s+([A-Z]\w*)/],
};
// Deepest indentation (columns) at which a definition counts: top level, plus members of
// impl/class bodies where the language puts them one level deep. Deeper = local helper.
const MAX_INDENT = { rust: 4, python: 4, c: 0, js: 0, go: 0, java: 4, lua: 0, shell: 0, ruby: 2 };

const LANG = {
	rs: "rust", py: "python", pyi: "python", c: "c", h: "c", cc: "c", cpp: "c", cxx: "c", hpp: "c", hh: "c", hxx: "c",
	js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "js", mts: "js", cts: "js", tsx: "js", go: "go",
	java: "java", kt: "java", kts: "java", scala: "java", lua: "lua", sh: "shell", bash: "shell", rb: "ruby",
};
const STOP = new Set(["main", "new", "init", "test", "tests", "self", "get", "set", "run", "default", "from", "into", "clone", "drop", "fmt", "next", "len", "data", "value", "type", "name", "index", "start", "end", "update", "setup", "build", "parse", "call", "apply", "string", "error", "result", "options", "config"]);

let files;
// Map the whole repository: git ls-files runs at the top level, so the result does not depend
// on the directory the user happened to be in. Path filters are relative to that directory.
let top;
try {
	top = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
	if (!top) throw new Error("empty toplevel");
} catch {
	console.error("repo-map: not inside a git repository");
	process.exit(2);
}
const scope = filters.map((f) => {
	const rel = path.relative(top, path.resolve(process.cwd(), f)) || ".";
	if (rel.startsWith("..")) {
		console.error(`repo-map: ${f} is outside the repository (${top})`);
		process.exit(2);
	}
	return rel;
});
try {
	files = execFileSync("git", ["ls-files", "-z", "--", ...scope], { cwd: top, encoding: "utf8", maxBuffer: 256 << 20 }).split("\0").filter(Boolean);
} catch {
	console.error("repo-map: git ls-files failed");
	process.exit(2);
}

const defs = []; // { file, line, name, text }
const texts = new Map(); // file -> content (for reference counting)
for (const f of files) {
	const lang = LANG[path.extname(f).slice(1).toLowerCase()] ?? (path.basename(f).match(/^(bashrc|\.bashrc|profile)$/) ? "shell" : undefined);
	let content;
	try {
		const full = path.join(top, f);
		const st = fs.statSync(full);
		if (!st.isFile() || st.size > 1_000_000) continue;
		content = fs.readFileSync(full, "utf8");
	} catch {
		continue;
	}
	if (content.includes("\0")) continue;
	texts.set(f, content);
	if (!lang) continue;
	const lines = content.split("\n");
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line.length > 400) continue;
		const indent = line.match(/^[ \t]*/)[0].replace(/\t/g, "    ").length;
		if (indent > MAX_INDENT[lang]) continue;
		for (const re of L[lang]) {
			const m = line.match(re);
			if (!m) continue;
			const name = m[1].split(/[.:]/).pop();
			if (name.length >= 3 && !STOP.has(name.toLowerCase())) defs.push({ file: f, line: i + 1, name, text: line.trim().replace(/\s*\{\s*$/, "").slice(0, 110) });
			break;
		}
	}
}

// --- rank: how many OTHER files mention the name ------------------------------------------------
const names = new Set(defs.map((d) => d.name));
const mentionedIn = new Map([...names].map((n) => [n, new Set()]));
for (const [f, content] of texts) {
	for (const word of new Set(content.match(/[A-Za-z_$][\w$]*/g) ?? [])) mentionedIn.get(word)?.add(f);
}
// Short all-lowercase names (log, text, check) are usually common words: their "references"
// are mostly coincidences, so they weigh less in the ranking.
const commonWord = (n) => /^[a-z]{1,6}$/.test(n);
for (const d of defs) {
	const users = mentionedIn.get(d.name);
	d.refs = users ? users.size - (users.has(d.file) ? 1 : 0) : 0;
	d.weight = commonWord(d.name) ? d.refs * 0.25 : d.refs;
}
const byFile = new Map();
for (const d of defs) {
	if (!byFile.has(d.file)) byFile.set(d.file, []);
	byFile.get(d.file).push(d);
}
const ranked = [...byFile]
	.map(([file, list]) => {
		const top = [...list].sort((a, b) => b.weight - a.weight).slice(0, perFile);
		return { file, score: top.reduce((s, d) => s + Math.log2(1 + d.weight), 0), defs: top.sort((a, b) => a.line - b.line), total: list.length };
	})
	.filter((r) => r.defs.some((d) => d.refs > 0) || byFile.size < 30)
	.sort((a, b) => b.score - a.score);

if (asJson) {
	console.log(JSON.stringify(ranked.map((r) => ({ file: r.file, score: Number(r.score.toFixed(2)), symbols: r.defs.map(({ name, line, refs, text }) => ({ name, line, refs, text })) })), null, 2));
	process.exit(0);
}

const out = [
	`# Repo map (${files.length} files, ${defs.length} definitions; ranked by how many other files use them)`,
	...(scope.length ? [`Scope: ${scope.join(" ")} (relative to the repository root ${top})`] : []),
	"",
	"Format: `file` - `line: definition  [used by N other files]`. Heuristic, for orientation: verify in the code.",
	"",
];
for (const r of ranked) {
	const block = [`${r.file}${r.total > r.defs.length ? `  (${r.defs.length} of ${r.total} definitions)` : ""}`, ...r.defs.map((d) => `  ${String(d.line).padStart(5)}: ${d.text}${d.refs ? `  [${d.refs}]` : ""}`)];
	if (out.length + block.length > maxLines) {
		out.push("", `... ${ranked.length - ranked.indexOf(r)} more files (raise --max-lines or pass paths to focus)`);
		break;
	}
	out.push(...block);
}
console.log(out.join("\n"));
