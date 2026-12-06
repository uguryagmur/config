#!/usr/bin/env node
// Validate the Mermaid diagrams in a markdown (or .mmd) file.
//
//   node check-mermaid.mjs <file.md|file.mmd> [--show] [--width 120]
//
// Each diagram is rendered with the same renderer pi uses in the terminal
// (lovely-mermaid, bundled with pi), and checked against common mermaid.js
// pitfalls. Exit codes: 0 clean, 1 a diagram does not render cleanly, 2 usage,
// 3 linted but not rendered because the renderer was not found.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
// --width N takes a value, so it must not be mistaken for the file argument
const files = [];
let show = false;
let width = 120;
for (let i = 0; i < args.length; i++) {
	const a = args[i];
	if (a === "--show") show = true;
	else if (a === "--width" || a.startsWith("--width=")) {
		const v = a === "--width" ? args[++i] : a.slice("--width=".length);
		if (!/^[1-9][0-9]*$/.test(v ?? "")) {
			console.error("check-mermaid: --width needs a positive integer");
			process.exit(2);
		}
		width = Number(v);
	} else if (!a.startsWith("--")) files.push(a);
}
const file = files[0];
if (!file) {
	console.error("usage: check-mermaid.mjs <file.md|file.mmd> [--show] [--width N]");
	process.exit(2);
}

async function loadRenderer() {
	const roots = [];
	if (process.env.PI_MANAGED_INSTALL_ROOT) roots.push(process.env.PI_MANAGED_INSTALL_ROOT);
	roots.push(path.join(os.homedir(), ".pi", "agent", "install"));
	for (const root of roots) {
		try {
			const version = fs.readFileSync(path.join(root, "current-version"), "utf8").trim();
			const entry = path.join(root, "releases", version, "node_modules", "lovely-mermaid", "dist", "index.js");
			if (fs.existsSync(entry)) return await import(pathToFileURL(entry).href);
		} catch {
			/* try the next root */
		}
	}
	try {
		return await import("lovely-mermaid");
	} catch {
		return undefined;
	}
}

function extractBlocks(text, isMmd) {
	if (isMmd) return [{ line: 1, src: text }];
	const blocks = [];
	const lines = text.split("\n");
	for (let i = 0; i < lines.length; i++) {
		if (/^\s*```\s*mermaid\s*$/.test(lines[i])) {
			const start = i + 1;
			let j = start;
			while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) j++;
			blocks.push({ line: start + 1, src: lines.slice(start, j).join("\n") });
			i = j;
		}
	}
	return blocks;
}

// Pitfalls mermaid.js (browsers, GitHub) rejects even when a lenient renderer copes.
const OPEN = /([A-Za-z_][\w-]*)\s*(\(\[|\[\(|\[\[|\(\(|\{\{|\[\/|\[\\|\[|\(|\{|>)/g;
const CLOSE = { "([": "])", "[(": ")]", "[[": "]]", "((": "))", "{{": "}}", "[/": "/]", "[\\": "\\]", "[": "]", "(": ")", "{": "}", ">": "]" };

function lint(src) {
	const issues = [];
	const header = src.trim().split("\n")[0].trim();
	if (!/^(flowchart|graph)\b/.test(header)) return issues;
	src.split("\n").forEach((raw, idx) => {
		const at = `line ${idx + 1}`;
		let line = raw.trim();
		if (!line || line.startsWith("%%") || /^(classDef|class|style|linkStyle|click)\b/.test(line)) return;
		// Edge labels: |text| must be quoted when they contain punctuation.
		for (const m of line.matchAll(/\|([^|]*)\|/g)) {
			const label = m[1].trim();
			if (!label.startsWith('"') && /[()[\]{}<>;#]/.test(label)) issues.push(`${at}: quote the edge label: |"${label}"|`);
		}
		// Blank out edge labels and quoted strings, then inspect node labels.
		line = line.replace(/\|[^|]*\|/g, "|L|").replace(/"[^"]*"/g, '"Q"');
		for (const m of line.matchAll(OPEN)) {
			const start = m.index + m[0].length;
			const close = CLOSE[m[2]];
			const end = line.indexOf(close, start);
			if (end === -1) continue;
			const label = line.slice(start, end).trim();
			if (label !== '"Q"' && /[()[\]{}<>;#:]/.test(label)) issues.push(`${at}: quote the label of node "${m[1]}": ${m[1]}${m[2]}"..."${close}`);
		}
		if (/(^|[\s&;>-])end\s*(-|&|;|$|\[|\(|\{)/.test(line) && !/^end\s*$/.test(line)) {
			issues.push(`${at}: "end" as a node id breaks flowcharts; use End or end_node`);
		}
	});
	return issues;
}

const text = fs.readFileSync(file, "utf8");
const blocks = extractBlocks(text, /\.mmd$/i.test(file));
if (!blocks.length) {
	console.log("no mermaid blocks found");
	process.exit(0);
}
const lm = await loadRenderer();
if (!lm) console.error("check-mermaid: warning: pi's renderer (lovely-mermaid) not found - only the lint checks ran (set PI_MANAGED_INSTALL_ROOT or install pi; exit code 3)");

let bad = 0;
for (const [i, block] of blocks.entries()) {
	const kind = block.src.trim().split(/\s/)[0] || "?";
	const problems = lint(block.src);
	let art = null;
	if (lm) {
		art = lm.render(block.src);
		if (!art) problems.push("pi cannot draw this diagram (unsupported type, or nothing parsed)");
		else for (const w of art.warnings) problems.push(`renderer: ${w}`);
	}
	const status = problems.length ? "✗" : "✓";
	const size = art ? ` ${art.width}x${art.plain.length}` : "";
	const wide = art && art.width > width ? ` (wider than ${width} columns: split it, or use TD instead of LR)` : "";
	console.log(`${status} diagram ${i + 1} (${kind}, line ${block.line})${size}${wide}`);
	for (const p of problems) console.log(`    - ${p}`);
	if (show && art) console.log(`${art.plain.join("\n")}\n`);
	if (problems.length) bad++;
}
console.log(bad ? `${bad}/${blocks.length} diagram(s) need fixes` : `all ${blocks.length} diagram(s) OK`);
// 3 = linted but not rendered (no renderer), so a caller can tell that from a clean run
process.exit(bad ? 1 : lm ? 0 : 3);
