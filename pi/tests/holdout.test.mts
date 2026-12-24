// Tests for the locked holdout (orchestra/holdout.ts), with the real sandbox where bwrap works.
// Run with: pi/tests/run.sh
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 900)}` : ""}`);
};
const h = await import(`${RT}/pkg/extensions/orchestra/holdout.ts`);
const { registerSandbox, Sandbox } = await import(`${RT}/pkg/extensions/orchestra/sandbox.ts`);

const proj = path.join(RT, "hold");
const rel = "thoughts/rpi/run1/discovery";
const dir = path.join(proj, rel);
const W = (f: string, body: string) => {
	fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
	fs.writeFileSync(path.join(dir, f), body);
};
W("data/train.csv", "train\n");
W("data/holdout/h.csv", "SECRET\n");
W("prereg.lock", "abc  prereg-I-01.md  t\nabc  prereg-I-02.md  t\nabc  prereg-I-01v2.md  t\n");
for (const id of ["I-01", "I-02", "I-01v2", "I-09"]) W(`experiments/${id}/run.sh`, "cat data\n");
execFileSync("git", ["init", "-q"], { cwd: proj });
const probe = new Sandbox({ cwd: proj, owns: [], network: false, writable: [], artifactsDir: "thoughts" });
const bwrap = !probe.problem();
probe.dispose();

/** A subagent with the real guard, tool and shell. */
const child = async (role: string, owns?: string[]) => {
	const env: Record<string, string> = { PI_ORCHESTRA_DEPTH: "1", PI_ORCHESTRA_ROLE: role, ...(owns ? { PI_ORCHESTRA_OWNS: JSON.stringify(owns) } : {}) };
	Object.assign(process.env, env);
	const handlers: [string, Function][] = [];
	const tools = new Map<string, any>();
	const pi: any = { on: (e: string, fn: Function) => handlers.push([e, fn]), registerTool: (t: any) => tools.set(t.name, t), getActiveTools: () => ["bash", "write"], getSettings: () => ({}) };
	h.registerHoldout(pi, registerSandbox(pi));
	const ctx: any = { cwd: proj, isProjectTrusted: () => false, sessionManager: { getSessionId: () => "s", getSessionFile: () => undefined } };
	const fire = async (e: string, event: unknown) => {
		for (const [name, fn] of handlers) if (name === e) { const r = await fn(event, ctx); if (r) return r; }
	};
	await fire("session_start", {});
	for (const k of Object.keys(env)) delete process.env[k];
	const run = (name: string, params: unknown) => tools.get(name).execute("id", params, undefined, undefined, ctx).then((x: any) => x.content.map((c: any) => c.text).join("\n"), (e: Error) => `THROWN ${e.message}`);
	return {
		tools,
		blocked: async (toolName: string, p?: string) => !!(await fire("tool_call", { toolName, input: { path: p } }))?.block,
		sh: (command: string) => run("bash", { command }),
		release: (id: string) => run("release_holdout", { id }),
		stop: () => fire("session_shutdown", {}),
	};
};
const own = (id: string) => [`${rel}/experiments/${id}/**`, `${rel}/results-${id}.md`];
const secret = `${rel}/data/holdout/h.csv`;

const a = await child("experimenter", own("I-01"));
const b = await child("experimenter", own("I-02"));
ok("file tools: the holdout is refused, other data is not", (await a.blocked("read", secret)) && (await a.blocked("ls", `${rel}/data/holdout`)) && !(await a.blocked("read", `${rel}/data/train.csv`)));
ok("... also through a grep from above", (await a.blocked("grep")) && (await a.blocked("grep", rel)) && !(await a.blocked("grep", `${rel}/experiments`)));
if (bwrap) {
	const out = await a.sh(`cat ${rel}/data/train.csv; cat ${secret}; echo x > ${secret}`);
	ok("shell: the holdout looks empty, and the agent is told why", out.includes("train") && !out.includes("SECRET") && out.includes("release_holdout"), out);
	ok("... and the real file is untouched", fs.readFileSync(path.join(proj, secret), "utf8") === "SECRET\n");
	const net = await a.sh("(exec 3<>/dev/tcp/1.1.1.1/53) 2>&1");
	ok("... and there is no network to download it again", /unreachable/i.test(net) && net.includes("until the holdout is released"), net);
	ok("the tool description says so", a.tools.get("bash").description.includes("off until release_holdout"));
} else console.log("SKIP: bwrap does not work here");

let r = await a.release("I-01");
ok("no release without validation results", r.includes("validation.md first"), r);
W("experiments/I-01/validation.md", `# Validation\n${"numbers ".repeat(20)}\n`);
r = await a.release("I-01");
ok("... nor without a chosen variant", r.includes("Chosen variant"), r);
W("experiments/I-01/validation.md", `# Validation\nChosen variant: B\n${"numbers ".repeat(20)}\n`);
r = await a.release("I-02");
ok("... nor for the idea of another experimenter", r.startsWith("THROWN"), r);
ok("nothing was logged so far", h.releases(dir).size === 0);
r = await a.release("I-01");
ok("released and logged, with a copy of the code", r.startsWith("Released") && h.releases(dir).get("I-01")?.sandbox === (bwrap ? "sandbox" : "no-sandbox") && fs.existsSync(path.join(dir, "releases/I-01/run.sh")), r);
ok("the ownership check does not blame the task for the log and the copy", h.isReleaseFile(path.join(dir, "holdout.log")) && h.isReleaseFile(path.join(dir, "releases/I-01/run.sh")) && !h.isReleaseFile(path.join(dir, "releases/I-02/run.sh")) && !h.isReleaseFile(path.join(dir, "results-I-02.md")) && !h.isReleaseFile(path.join(proj, "holdout.log")));
ok("a second call changes nothing", (await a.release("I-01")).includes("already open") && fs.readFileSync(path.join(dir, "holdout.log"), "utf8").trim().split("\n").length === 1);
ok("open for this idea", !(await a.blocked("read", secret)) && (!bwrap || (await a.sh(`cat ${secret}`)).includes("SECRET")));
ok("still locked for the others", (await b.blocked("read", secret)) && (!bwrap || !(await b.sh(`cat ${secret}`)).includes("SECRET")));

W("experiments/I-01v2/validation.md", `Chosen variant: B\n${"numbers ".repeat(20)}\n`);
W("experiments/I-09/validation.md", `Chosen variant: B\n${"numbers ".repeat(20)}\n`);
const v2 = await child("experimenter", own("I-01v2"));
r = await v2.release("I-01v2");
ok("a new version of an idea gets no second look", r.includes("already used for I-01"), r);
const nine = await child("experimenter", own("I-09"));
r = await nine.release("I-09");
ok("no release without a locked preregistration", r.includes("prereg-I-09.md is not locked"), r);

const seen = async (role: string, owns?: string[]) => {
	const c = await child(role, owns);
	const v = !(await c.blocked("read", secret)) && (!bwrap || (await c.sh(`cat ${secret}`)).includes("SECRET"));
	const t = c.tools.has("release_holdout");
	await c.stop();
	return `${v}/${t}`;
};
ok("data worker and auditors see it", (await seen("worker", [`${rel}/data/**`])) === "true/false" && (await seen("experiment-auditor", [`${rel}/audit-I-02.md`])) === "true/false");
ok("screeners and gatherers do not, nor a worker used as an experimenter", (await seen("screener", [`${rel}/prereg-I-03.md`])) === "false/false" && (await seen("gatherer", [`${rel}/dossier.md`])) === "false/false" && (await seen("worker", own("I-02"))) === "false/false");
ok("roles outside discovery are not affected", (await seen("rpi-implementer", ["src/**"])) === "true/false");

// ---- what the flow checks at the end --------------------------------------------------------
ok("a released pass is fine", h.holdoutProblems(dir, "I-01", "pass").length === 0);
ok("a pass without a release is not", h.holdoutProblems(dir, "I-02", "pass")[0]?.includes("without a logged release"));
W("results-I-02.md", "Verdict: kill\nVariants tried: 2\np-value: n/a\n");
ok("killed on validation: no release needed", h.holdoutProblems(dir, "I-02", "kill").length === 0);
W("results-I-02.md", "Verdict: kill\nVariants tried: 2\np-value: 0.4\n");
ok("... but no p-value either", h.holdoutProblems(dir, "I-02", "kill").length === 1);
W("experiments/I-01/validation.md", "Chosen variant: C\n");
ok("a choice changed after the release is found", h.holdoutProblems(dir, "I-01", "pass")[0]?.includes("changed after"));
fs.renameSync(path.join(dir, "data/holdout"), path.join(dir, "data/other"));
ok("discoveries without a separate holdout work as before", h.holdoutProblems(dir, "I-02", "pass").length === 0 && !(await b.blocked("grep")));
for (const c of [a, b, v2, nine]) await c.stop();

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
