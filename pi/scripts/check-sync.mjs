#!/usr/bin/env node
// check-sync: the rpi flow is described in several places that must agree.
//
//   extensions/orchestra/rpi.ts        the truth: STAGES, STAGE_LABEL, SIZE_BUDGETS, RPI_TOOLS
//   extensions/orchestra/config.ts     GATES (the order of the budget columns)
//   skills/rpi-flow/references/stages.md   one "## <stage>" card per stage
//   skills/rpi-flow/SKILL.md           the flow diagram, the size/budget table, the tools
//   docs/pi.md                         a verbatim copy of the diagram, the size/budget table
//   all skills + docs                  every mermaid diagram renders (check-mermaid.mjs)
//
//   skills/*/SKILL.md                  every skill: a "For humans" section with a diagram,
//                                      listed in README.md and docs/pi.md
//
// Run from anywhere: node pi/scripts/check-sync.mjs   (exit 1 on any mismatch)
//                    node pi/scripts/check-sync.mjs --fix   (first copies the skill's flow
//                    diagram into docs/pi.md, the one thing that is a verbatim copy)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(pkg, "..");
const read = (p) => fs.readFileSync(path.join(pkg, p), "utf8");
const rpiTs = read("extensions/orchestra/rpi.ts");
const stagesMd = read("skills/rpi-flow/references/stages.md");
const skill = read("skills/rpi-flow/SKILL.md");
const docsPath = path.join(repo, "docs/pi.md");
let docs = fs.readFileSync(docsPath, "utf8");
const readme = fs.readFileSync(path.join(repo, "README.md"), "utf8");

if (process.argv.includes("--fix")) {
	const skillDiagram = skill.match(/```mermaid\n[\s\S]*?```/)[0];
	const at = docs.indexOf("### The flow");
	const old = docs.slice(at).match(/```mermaid\n[\s\S]*?```/)[0];
	if (old !== skillDiagram) {
		docs = docs.slice(0, at) + docs.slice(at).replace(old, () => skillDiagram);
		fs.writeFileSync(docsPath, docs);
		console.log("fixed: copied the rpi-flow diagram into docs/pi.md");
	}
}

const problems = [];
const check = (name, ok, detail = "") => {
	console.log(`${ok ? "✓" : "✗"} ${name}${ok || !detail ? "" : `\n    ${detail}`}`);
	if (!ok) problems.push(name);
};

// --- the truth, from rpi.ts ---------------------------------------------------
const stages = JSON.parse(rpiTs.match(/export const STAGES: Stage\[\] = (\[[^\]]*\])/)[1]);
const labels = Object.fromEntries([...rpiTs.match(/const STAGE_LABEL[^{]*\{([^}]*)\}/)[1].matchAll(/(\w+): "([^"]+)"/g)].map((m) => [m[1], m[2]]));
const tools = JSON.parse(rpiTs.match(/export const RPI_TOOLS = (\[[^\]]*\])/)[1]);
const gates = JSON.parse(read("extensions/orchestra/config.ts").match(/export const GATES: Gate\[\] = (\[[^\]]*\])/)[1]);
const sizes = {};
for (const m of rpiTs.match(/const SIZE_BUDGETS[^=]*= \{([\s\S]*?)\n\};/)[1].matchAll(/(\w+): \{([^}]*)\}/g)) {
	const b = Object.fromEntries([...m[2].matchAll(/(\w+): (\d+)/g)].map((x) => [x[1], Number(x[2])]));
	sizes[m[1]] = gates.map((g) => b[g]);
}

// --- stage cards ------------------------------------------------------------------
const cards = [...stagesMd.matchAll(/^## (\w+)\s*$/gm)].map((m) => m[1]);
check("stage cards = STAGES (same names, same order)", JSON.stringify(cards) === JSON.stringify(stages), `cards: ${cards.join(", ")}\n    STAGES: ${stages.join(", ")}`);

// --- diagrams -----------------------------------------------------------------------
const diagramOf = (text) => text.match(/```mermaid\n[\s\S]*?```/)?.[0] ?? "";
const skillDiagram = diagramOf(skill);
const docsFlow = docs.slice(docs.indexOf("### The flow"));
check("docs/pi.md flow diagram is a verbatim copy of the skill's", diagramOf(docsFlow) === skillDiagram);
const lower = skillDiagram.toLowerCase();
const missing = stages.filter((s) => !lower.includes(labels[s].toLowerCase()));
check("every stage appears in the skill diagram", !missing.length, `missing: ${missing.map((s) => labels[s]).join(", ")}`);

// --- size / budget tables -------------------------------------------------------------
const rowNums = (row) => (row.match(/\d+/g) ?? []).map(Number);
for (const [size, want] of Object.entries(sizes)) {
	const skillRow = skill.split("\n").find((l) => new RegExp(`^\\| ${size}\\b`).test(l));
	const skillNums = skillRow ? rowNums(skillRow.split("|").slice(2).join("|")) : [];
	check(`rpi-flow SKILL budget row "${size}" = SIZE_BUDGETS`, JSON.stringify(skillNums.slice(-gates.length)) === JSON.stringify(want), `table: ${skillRow ?? "(missing)"}\n    code: ${want.join(" / ")}`);
	const docsRow = docs.split("\n").find((l) => new RegExp(`^\\| ${size} \\|`).test(l));
	const docsNums = docsRow ? rowNums(docsRow.split("|").at(-2)) : [];
	check(`docs/pi.md budget row "${size}" = SIZE_BUDGETS`, JSON.stringify(docsNums) === JSON.stringify(want), `table: ${docsRow ?? "(missing)"}\n    code: ${want.join(" / ")}`);
}

// --- tools documented ---------------------------------------------------------------------
const undocumented = tools.filter((t) => !skill.includes(t) && !stagesMd.includes(t));
check("every rpi_* tool is mentioned in the skill or the stage cards", !undocumented.length, `missing: ${undocumented.join(", ")}`);

// --- every skill is explained where humans look ------------------------------------------
const skillNames = fs.readdirSync(path.join(pkg, "skills")).filter((d) => fs.existsSync(path.join(pkg, "skills", d, "SKILL.md")));
for (const name of skillNames) {
	const body = read(`skills/${name}/SKILL.md`);
	const front = body.match(/^---\n(?:[\s\S]*?\n)?name: ([\w-]+)/);
	const humans = body.indexOf("## For humans");
	check(`skill ${name}: has a "## For humans" section with a diagram`, humans >= 0 && body.indexOf("```mermaid", humans) >= 0 && body.indexOf("```mermaid", humans) < (body.indexOf("\n## ", humans + 5) === -1 ? Infinity : body.indexOf("\n## ", humans + 5)));
	check(`skill ${name}: frontmatter name matches the directory`, front?.[1] === name, `name: ${front?.[1]}`);
	const docsSkills = docs.slice(docs.indexOf("## 3. Skills"), docs.indexOf("## 4."));
	check(`skill ${name}: listed in docs/pi.md "Skills"`, docsSkills.includes(`\`${name}\``));
	const readmeSkills = readme.slice(readme.indexOf("## pi skills, explained"));
	check(`skill ${name}: listed in README.md "pi skills, explained"`, readme.includes("## pi skills, explained") && readmeSkills.includes(`\`${name}\``));
}

// --- package paths that resolve from any project ------------------------------------------
// Skills are read with their own directory as base: another skill is ../<name>/..., never
// skills/<name>/ (that only works inside this repo). Stage cards and role prompts may use
// skills/<name>/ because the extension makes those absolute (withSkillPaths).
const skillFiles = fs.readdirSync(path.join(pkg, "skills")).flatMap((d) => {
	const dir = path.join("skills", d);
	const refs = path.join(pkg, dir, "references");
	return [path.join(dir, "SKILL.md"), ...(fs.existsSync(refs) ? fs.readdirSync(refs).map((f) => path.join(dir, "references", f)) : [])];
}).filter((f) => f.endsWith(".md") && fs.existsSync(path.join(pkg, f)) && f !== "skills/rpi-flow/references/stages.md");
const unresolved = skillFiles.flatMap((f) =>
	read(f)
		.split("\n")
		.map((l, i) => [l, i + 1])
		.filter(([l]) => /(^|[\s`(])(pi\/)?skills\/[\w-]+\//.test(l))
		.map(([, n]) => `${f}:${n}`),
);
check("skill files reference other skills as ../<name>/ (not skills/<name>/)", !unresolved.length, unresolved.join(", "));
const orchestra = JSON.parse(read("orchestra.json"));
const agentNames = fs.readdirSync(path.join(pkg, "agents")).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
const unknownRoles = Object.keys(orchestra.roles ?? {}).filter((r) => !agentNames.includes(r));
check("every role in orchestra.json has pi/agents/<role>.md", !unknownRoles.length, unknownRoles.join(", "));
const undocumentedRoles = agentNames.filter((r) => !docs.includes(`\`${r}\``));
check("every role is in the docs/pi.md roles table", !undocumentedRoles.length, undocumentedRoles.join(", "));

// --- every mermaid diagram renders --------------------------------------------------------
const checker = path.join(pkg, "skills/data-flow-analysis/scripts/check-mermaid.mjs");
const withMermaid = [
	...fs.readdirSync(path.join(pkg, "skills")).flatMap((d) => {
		const dir = path.join(pkg, "skills", d);
		const files = [path.join(dir, "SKILL.md")];
		const refs = path.join(dir, "references");
		if (fs.existsSync(refs)) files.push(...fs.readdirSync(refs).map((f) => path.join(refs, f)));
		return files;
	}),
	...fs.readdirSync(path.join(repo, "docs")).map((f) => path.join(repo, "docs", f)),
	path.join(repo, "README.md"),
	path.join(repo, "AGENTS.md"),
].filter((f) => f.endsWith(".md") && fs.existsSync(f) && fs.readFileSync(f, "utf8").includes("```mermaid"));
for (const f of withMermaid) {
	let ok = true;
	let out = "";
	try {
		execFileSync(process.execPath, [checker, f], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	} catch (e) {
		ok = false;
		out = `${e.stdout ?? ""}`.trim().split("\n").slice(0, 6).join("\n    ");
	}
	check(`mermaid renders: ${path.relative(repo, f)}`, ok, out);
}

console.log(problems.length ? `\n${problems.length} problem(s)` : "\nall in sync");
process.exit(problems.length ? 1 : 0);
