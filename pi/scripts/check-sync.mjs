#!/usr/bin/env node
// check-sync: the rpi flow is described in several places that must agree.
//
//   extensions/orchestra/rpi.ts        the truth: STAGES, STAGE_LABEL, SIZE_BUDGETS, RPI_TOOLS
//   extensions/orchestra/config.ts     GATES (the order of the budget columns)
//   skills/rpi-flow/references/stages.md   one "## <stage>" card per stage
//   skills/rpi-flow/SKILL.md           the flow diagram, the size/budget table, the tools
//   docs/rpi.md                        a verbatim copy of the diagram, the size/budget table
//   docs/pi.md                         the skills table and the roles table
//   all skills + docs                  every mermaid diagram renders (check-mermaid.mjs)
//
//   skills/*/SKILL.md                  what the agent reads: short (size limit), a description that
//                                      says WHEN to use it, every reference file linked
//   skills/*/README.md                 what the owner reads (never loaded by the agent): purpose and
//                                      a diagram (rpi-flow keeps its diagram in SKILL.md)
//                                      every skill is listed in the root README.md, docs/pi.md and docs/zed.md
//   zed/pi-only-skills                 the skills the Zed Agent does not get (they need pi's own tools)
//
// Run from anywhere: node pi/scripts/check-sync.mjs   (exit 1 on any mismatch)
//                    node pi/scripts/check-sync.mjs --fix   (first copies the skill's flow
//                    diagram into docs/rpi.md, the one thing that is a verbatim copy)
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
const flowDocPath = path.join(repo, "docs/rpi.md");
let flowDoc = fs.readFileSync(flowDocPath, "utf8");
const docs = fs.readFileSync(path.join(repo, "docs/pi.md"), "utf8");
const readme = fs.readFileSync(path.join(repo, "README.md"), "utf8");

if (process.argv.includes("--fix")) {
	const skillDiagram = skill.match(/```mermaid\n[\s\S]*?```/)[0];
	const at = flowDoc.indexOf("## The flow");
	const old = flowDoc.slice(at).match(/```mermaid\n[\s\S]*?```/)[0];
	if (old !== skillDiagram) {
		flowDoc = flowDoc.slice(0, at) + flowDoc.slice(at).replace(old, () => skillDiagram);
		fs.writeFileSync(flowDocPath, flowDoc);
		console.log("fixed: copied the rpi-flow diagram into docs/rpi.md");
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
const docsFlow = flowDoc.slice(flowDoc.indexOf("## The flow"));
check("docs/rpi.md flow diagram is a verbatim copy of the skill's", diagramOf(docsFlow) === skillDiagram);
const lower = skillDiagram.toLowerCase();
const missing = stages.filter((s) => !lower.includes(labels[s].toLowerCase()));
check("every stage appears in the skill diagram", !missing.length, `missing: ${missing.map((s) => labels[s]).join(", ")}`);

// --- size / budget tables -------------------------------------------------------------
const rowNums = (row) => (row.match(/\d+/g) ?? []).map(Number);
for (const [size, want] of Object.entries(sizes)) {
	const skillRow = skill.split("\n").find((l) => new RegExp(`^\\| ${size}\\b`).test(l));
	const skillNums = skillRow ? rowNums(skillRow.split("|").slice(2).join("|")) : [];
	check(`rpi-flow SKILL budget row "${size}" = SIZE_BUDGETS`, JSON.stringify(skillNums.slice(-gates.length)) === JSON.stringify(want), `table: ${skillRow ?? "(missing)"}\n    code: ${want.join(" / ")}`);
	const docsRow = flowDoc.split("\n").find((l) => new RegExp(`^\\| ${size} \\|`).test(l));
	const docsNums = docsRow ? rowNums(docsRow.split("|").at(-2)) : [];
	check(`docs/rpi.md budget row "${size}" = SIZE_BUDGETS`, JSON.stringify(docsNums) === JSON.stringify(want), `table: ${docsRow ?? "(missing)"}\n    code: ${want.join(" / ")}`);
}

// --- tools documented ---------------------------------------------------------------------
const undocumented = tools.filter((t) => !skill.includes(t) && !stagesMd.includes(t));
check("every rpi_* tool is mentioned in the skill or the stage cards", !undocumented.length, `missing: ${undocumented.join(", ")}`);

// --- every skill is explained where humans look ------------------------------------------
const skillNames = fs.readdirSync(path.join(pkg, "skills")).filter((d) => fs.existsSync(path.join(pkg, "skills", d, "SKILL.md")));
// SKILL.md is loaded into the model every time the skill runs: keep it short. The human
// explanation (what it does, why, a diagram) lives in the skill's README.md, which is not loaded.
const SKILL_MAX_BYTES = { default: 4096, "rpi-flow": 9216 };
for (const name of skillNames) {
	const body = read(`skills/${name}/SKILL.md`);
	const front = body.match(/^---\n(?:[\s\S]*?\n)?name: ([\w-]+)/);
	// a description with ": " in it must be quoted to be valid YAML
	const description = (body.match(/^description: (.*)$/m)?.[1] ?? "").replace(/^"(.*)"$/, "$1");
	check(`skill ${name}: description is valid YAML (quoted when it contains ": ")`, !/^description: [^"'].*: /m.test(body));
	const userOnly = /^disable-model-invocation: true$/m.test(body);
	const limit = SKILL_MAX_BYTES[name] ?? SKILL_MAX_BYTES.default;
	check(`skill ${name}: SKILL.md is at most ${limit} bytes`, Buffer.byteLength(body) <= limit, `${Buffer.byteLength(body)} bytes: cut what the model already knows, move the rest to references/`);
	check(`skill ${name}: description is a trigger ("Use when ...", at most 300 characters)`, userOnly || (description.startsWith("Use when") && description.length <= 300), `${description.length} characters: ${description.slice(0, 80)}`);
	check(`skill ${name}: frontmatter name matches the directory`, front?.[1] === name, `name: ${front?.[1]}`);
	const readmeFile = path.join(pkg, "skills", name, "README.md");
	const readmeBody = fs.existsSync(readmeFile) ? fs.readFileSync(readmeFile, "utf8") : "";
	const diagramIn = name === "rpi-flow" ? body : readmeBody;
	check(`skill ${name}: README.md for humans, with a diagram`, readmeBody.length > 0 && diagramIn.includes("```mermaid"), name === "rpi-flow" ? "README.md missing, or no diagram in SKILL.md" : "skills/<name>/README.md missing or without a mermaid diagram");
	const refsDir = path.join(pkg, "skills", name, "references");
	const unlinked = fs.existsSync(refsDir) ? fs.readdirSync(refsDir).filter((f) => f.endsWith(".md") && !body.includes(f)) : [];
	check(`skill ${name}: every references/*.md is linked from SKILL.md`, !unlinked.length, unlinked.join(", "));
	const docsSkills = docs.split(/^## /m).find((s) => s.startsWith("Skills\n")) ?? "";
	check(`skill ${name}: listed in docs/pi.md "Skills"`, docsSkills.includes(`\`${name}\``));
	const readmeSkills = readme.slice(readme.indexOf("## pi skills, explained"));
	check(`skill ${name}: listed in README.md "pi skills, explained"`, readme.includes("## pi skills, explained") && readmeSkills.includes(`\`${name}\``));
}

// --- Zed shares the skills (~/.agents/skills): the list of pi-only skills is real, every skill is documented there --------
const zedDoc = fs.readFileSync(path.join(repo, "docs/zed.md"), "utf8");
const piOnly = fs.readFileSync(path.join(repo, "zed/pi-only-skills"), "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.trim());
const unknownPiOnly = piOnly.filter((n) => !skillNames.includes(n));
check("zed/pi-only-skills names only existing skills", !unknownPiOnly.length, unknownPiOnly.join(", "));
for (const name of skillNames) check(`skill ${name}: mentioned in docs/zed.md`, zedDoc.includes(`\`${name}\``));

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
		const files = [path.join(dir, "SKILL.md"), path.join(dir, "README.md")];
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
