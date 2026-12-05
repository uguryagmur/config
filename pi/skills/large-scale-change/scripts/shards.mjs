#!/usr/bin/env node
// shards.mjs - split the files of a large-scale change into independent shards.
//
//   rg -l 'old_name' | node shards.mjs [--max-files 40] [--depth 2] [--json] [--codeowners PATH]
//
// Reads file paths (relative to the repository root) on stdin. Groups them:
//   1. by owner, when a CODEOWNERS file exists (.github/, docs/ or the root; last match wins);
//   2. otherwise by directory prefix (--depth levels deep, default 2);
// then splits groups larger than --max-files (default 40) and merges small groups of the same
// owner/parent into shards of at most --max-files. Prints a Markdown table (or JSON with
// --json) with the shard number, owner/directory, file count and the paths to use as `owns`.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, dflt) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : dflt;
};
const maxFiles = Number(opt("max-files", 40));
const depth = Number(opt("depth", 2));
const asJson = args.includes("--json");

const files = fs
	.readFileSync(0, "utf8")
	.split("\n")
	.map((l) => l.trim().replace(/^\.\//, ""))
	.filter(Boolean)
	.sort();
if (!files.length) {
	console.error("no files on stdin (e.g. rg -l 'pattern' | node shards.mjs)");
	process.exit(2);
}

// --- CODEOWNERS -------------------------------------------------------------------------
function loadCodeowners() {
	const candidates = [opt("codeowners"), ".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"].filter(Boolean);
	const file = candidates.find((f) => fs.existsSync(f));
	if (!file) return undefined;
	const rules = [];
	for (const line of fs.readFileSync(file, "utf8").split("\n")) {
		const t = line.trim();
		if (!t || t.startsWith("#")) continue;
		const [pattern, ...owners] = t.split(/\s+/);
		rules.push({ re: globToRe(pattern), owners: owners.join(" ") || "(no owner)" });
	}
	return { file, rules };
}
function globToRe(pattern) {
	let p = pattern;
	const anchored = p.startsWith("/");
	if (anchored) p = p.slice(1);
	if (p.endsWith("/")) p += "**";
	let re = "";
	for (let i = 0; i < p.length; i++) {
		const c = p[i];
		if (c === "*" && p[i + 1] === "*") {
			re += ".*";
			i++;
		} else if (c === "*") re += "[^/]*";
		else if (c === "?") re += "[^/]";
		else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
	}
	// a pattern without a slash matches at any depth; a directory name matches everything below it
	const prefix = anchored || p.includes("/") ? "^" : "(^|.*/)";
	return new RegExp(`${prefix}${re}(/.*)?$`);
}
const codeowners = loadCodeowners();
const ownerOf = (f) => {
	let owner;
	for (const r of codeowners.rules) if (r.re.test(f)) owner = r.owners; // last match wins
	return owner ?? "(no owner)";
};
const dirOf = (f) => {
	const parts = path.posix.dirname(f).split("/");
	return parts[0] === "." ? "." : parts.slice(0, depth).join("/");
};

// --- group, split, merge ----------------------------------------------------------------------
const groups = new Map();
for (const f of files) {
	const key = codeowners ? `${ownerOf(f)} :: ${dirOf(f)}` : dirOf(f);
	if (!groups.has(key)) groups.set(key, []);
	groups.get(key).push(f);
}
const chunks = [];
for (const [key, list] of groups) {
	for (let i = 0; i < list.length; i += maxFiles) chunks.push({ key, files: list.slice(i, i + maxFiles) });
}
// merge small chunks that share an owner (or a parent directory) up to maxFiles
const parentOf = (key) => (codeowners ? key.split(" :: ")[0] : key.split("/").slice(0, -1).join("/") || key);
const shards = [];
for (const c of chunks) {
	const last = shards.at(-1);
	if (last && parentOf(last.keys[0]) === parentOf(c.key) && last.files.length + c.files.length <= maxFiles) {
		last.keys.push(c.key);
		last.files.push(...c.files);
	} else {
		shards.push({ keys: [c.key], files: [...c.files] });
	}
}

// owns: a whole directory only when every input file under it (at any depth) is in this
// shard - parallel shards need disjoint owns; otherwise the shard's files themselves.
const shardOf = new Map();
shards.forEach((s, i) => s.files.forEach((f) => shardOf.set(f, i)));
const exclusive = (d, i) => files.every((f) => !f.startsWith(`${d}/`) || shardOf.get(f) === i);
const owns = (s, i) => {
	const byDir = new Map();
	for (const f of s.files) {
		const d = path.posix.dirname(f);
		if (!byDir.has(d)) byDir.set(d, []);
		byDir.get(d).push(f);
	}
	const result = [];
	for (const [d, list] of byDir) {
		if (d !== "." && list.length > 1 && exclusive(d, i)) result.push(`${d}/`);
		else result.push(...list);
	}
	return result;
};

const out = shards.map((s, i) => ({ shard: i + 1, group: s.keys.join(", "), files: s.files.length, owns: owns(s, i), paths: s.files }));
if (asJson) {
	console.log(JSON.stringify({ codeowners: codeowners?.file ?? null, shards: out }, null, 2));
} else {
	console.log(`${files.length} files -> ${out.length} shard(s), max ${maxFiles} files each, grouped by ${codeowners ? `owner (${codeowners.file}) and directory` : `directory (depth ${depth})`}\n`);
	console.log("| Shard | Group | Files | owns |");
	console.log("|---|---|---|---|");
	for (const s of out) console.log(`| ${s.shard} | ${s.group} | ${s.files} | ${s.owns.map((o) => `\`${o}\``).join(" ")} |`);
	console.log("\nowns = a directory when no other shard has files there, else the files; the lists are disjoint, so shards can run in parallel.");
}
