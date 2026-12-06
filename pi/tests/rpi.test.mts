// Tests for the rpi state machine (baseline stage, task sizes, required artifacts), the
// stale-research check and intentional compaction, with a mock ExtensionAPI and a scratch
// git repo. Run with: pi/tests/run.sh  (it prepares RT_DIR and calls this file).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const RT = process.env.RT_DIR!;
const proj = path.join(RT, "proj");
fs.rmSync(proj, { recursive: true, force: true });
fs.mkdirSync(path.join(proj, "src"), { recursive: true });
const sh = (...args: string[]) => execFileSync("git", args, { cwd: proj, encoding: "utf8" });
fs.writeFileSync(path.join(proj, "src/lib.rs"), "pub fn a() {}\n");
fs.writeFileSync(path.join(proj, "src/other.rs"), "pub fn b() {}\n");
sh("init", "-q");
sh("-c", "user.email=t@t", "-c", "user.name=t", "add", "-A");
sh("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
const commit = (msg: string, file: string, body: string) => {
	fs.writeFileSync(path.join(proj, file), body);
	sh("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qam", msg);
};

let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 400)}` : ""}`);
};

// ---- mock pi -----------------------------------------------------------------
const tools = new Map<string, any>();
const handlers = new Map<string, Function[]>();
const sent: { msg: any; opts: any }[] = [];
const pi: any = {
	registerTool: (t: any) => tools.set(t.name, t),
	registerCommand: () => {},
	on: (ev: string, fn: Function) => handlers.set(ev, [...(handlers.get(ev) ?? []), fn]),
	exec: async (cmd: string, args: string[], o: any) => {
		try {
			return { code: 0, stdout: execFileSync(cmd, args, { cwd: o?.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }), stderr: "" };
		} catch (e: any) {
			return { code: e.status ?? 1, stdout: e.stdout ?? "", stderr: "" };
		}
	},
	sendMessage: (msg: any, opts: any) => sent.push({ msg, opts }),
	sendUserMessage: () => {},
	appendEntry: () => {},
	getActiveTools: () => [],
	setActiveTools: () => {},
	getSessionName: () => "x",
	setSessionName: () => {},
	getCommands: () => [],
	getAllTools: () => [],
	events: { emit: () => {}, on: () => {} },
};
let usage = 10;
let windowSize = 100_000; // 1M-token models: percent stays low while tokens grow
const compacts: any[] = [];
const ctx: any = {
	cwd: proj,
	hasUI: false,
	isProjectTrusted: () => false,
	getContextUsage: () => ({ tokens: (usage * windowSize) / 100, contextWindow: windowSize, percent: usage }),
	compact: (o: any) => {
		compacts.push(o);
		o.onComplete?.({});
	},
	ui: { notify: () => {}, setWidget: () => {} },
	sessionManager: { getBranch: () => [] },
	isIdle: () => true,
};

const rpiMod = await import(`${RT}/pkg/extensions/orchestra/rpi.ts`);
const { default: orchestra } = await import(`${RT}/pkg/extensions/orchestra/index.ts`);
orchestra(pi);
const config = { ...(await import(`${RT}/pkg/extensions/orchestra/config.ts`)).DEFAULT_CONFIG };

// session_start restores from entries; inject our run through the host instead:
const state = rpiMod.createRun(proj, config, "Add feature X to the library", "auto");
ok("new run starts at baseline", state.stage === "baseline");
for (const fn of handlers.get("session_start") ?? []) await fn({}, ctx);
// attach the run the way /rpi does (host.set via the registered command path is UI-heavy): emulate session entry
ctx.sessionManager.getBranch = () => [{ type: "custom", customType: "orchestra-rpi", data: { runDir: state.runDir } }];
for (const fn of handlers.get("session_start") ?? []) await fn({}, ctx);

const call = async (name: string, params: any) => {
	const r = await tools.get(name).execute("id", params, undefined, undefined, ctx);
	return { text: r.content[0].text as string, isError: !!r.isError, details: r.details };
};
const load = () => rpiMod.loadState(state.runDir)!;

// ---- baseline stage -----------------------------------------------------------
let r = await call("rpi_status", {});
ok("status shows the baseline card", r.text.includes("## baseline"), r.text);
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("baseline -> research refused without size", r.isError && r.text.includes("set_size"), r.text);
r = await call("rpi_config", { action: "set_size", size: "large", reason: "touches the public API" });
ok("set_size large applies budgets", !r.isError && load().budgets.plan_review === 3 && load().budgets.research_review === 3, r.text);
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("baseline -> research refused without baseline doc", r.isError && r.text.includes("01-baseline.md"), r.text);
fs.writeFileSync(path.join(state.runDir, "research/01-baseline.md"), `# Baseline\n${"build: cargo build; tests: cargo test (2 failing before change)\n".repeat(5)}`);
r = await call("rpi_transition", { to: "research", reason: "baseline written" });
ok("baseline -> research with doc", !r.isError && load().stage === "research" && !!load().baseCommit, r.text);
ok("transition returns the research card", r.text.includes("## research"), r.text);

// ---- research -> research_review (impact map) -------------------------------------
fs.writeFileSync(path.join(state.runDir, "research/idea-1-x.md"), "# Idea 1\nLives in `src/lib.rs:1` and `src/other.rs:1`.\n");
r = await call("rpi_transition", { to: "research_review", reason: "done" });
ok("large: research_review refused without impact map", r.isError && r.text.includes("02-impact.md"), r.text);
fs.writeFileSync(path.join(state.runDir, "research/02-impact.md"), `# Impact\n${"- `src/lib.rs:1` a() <- called by tests\n".repeat(8)}`);
r = await call("rpi_transition", { to: "research_review", reason: "done" });
ok("research -> research_review with impact map", !r.isError && !!load().researchCommit, r.text);

// ---- staleness -------------------------------------------------------------------
r = await call("rpi_status", {});
ok("no stale warning without new commits", !r.text.includes("Stale-research"), r.text);
commit(`rpi ${state.id}: phase 1 - own work`, "src/lib.rs", "pub fn a() { /* own */ }\n");
r = await call("rpi_status", {});
ok("the run's own commits are ignored", !r.text.includes("Stale-research"), r.text);
commit("upstream: change other", "src/other.rs", "pub fn b() { /* upstream */ }\n");
r = await call("rpi_status", {});
ok("foreign commit on a cited file -> warning", r.text.includes("⚠ Stale-research") && r.text.includes("src/other.rs"), r.text);
fs.writeFileSync(path.join(proj, "README.md"), "x\n");
sh("add", "README.md");
sh("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "docs");
r = await call("rpi_status", {});
ok("uncited change is counted but not listed", r.text.includes("src/other.rs") && !r.text.includes("README.md"), r.text);

// medium: impact map optional with a note
const s2 = rpiMod.createRun(proj, config, "Small medium task", "auto");
ctx.sessionManager.getBranch = () => [{ type: "custom", customType: "orchestra-rpi", data: { runDir: s2.runDir } }];
for (const fn of handlers.get("session_start") ?? []) await fn({}, ctx);
await call("rpi_config", { action: "set_size", size: "small", reason: "one function" });
r = await call("rpi_transition", { to: "research", reason: "small" });
ok("small task may skip the baseline doc", !r.isError, r.text);
await call("rpi_config", { action: "set_size", size: "medium", reason: "found coupling" });
r = await call("rpi_transition", { to: "research_review", reason: "done" });
ok("medium without impact map: allowed with a note", !r.isError && r.text.includes("no research/02-impact.md"), r.text);
ok("re-sizing never lowers budgets below used", rpiMod.loadState(s2.runDir)!.budgets.research_review === 2);

// ---- intentional compaction --------------------------------------------------------
sent.length = 0;
usage = 40;
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
ok("below threshold: no nudge", sent.length === 0);
usage = 65;
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
ok("above threshold: one steer nudge", sent.length === 1 && sent[0].opts.deliverAs === "steer" && /rpi_compact/.test(sent[0].msg.content), JSON.stringify(sent));
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
ok("nudged only once", sent.length === 1);
r = await call("rpi_compact", { handoff: "Stage research_review; batch b3 running; next: decide idea." });
const s2dir = s2.runDir;
ok("rpi_compact writes handoff.md", fs.readFileSync(path.join(s2dir, "handoff.md"), "utf8").includes("batch b3"), r.text);
for (const fn of handlers.get("agent_settled") ?? []) await fn({ aborted: false }, ctx);
ok("agent_settled compacts with run-specific instructions", compacts.length === 1 && compacts[0].customInstructions.includes(rpiMod.loadState(s2dir)!.id));
const last = sent.at(-1)!;
ok("continues after compaction (followUp + triggerTurn, handoff path)", last.opts.triggerTurn === true && last.msg.content.includes("handoff.md"), JSON.stringify(last));
ok("state: counters reset, 1 compaction", (() => { const c = rpiMod.loadState(s2dir)!.context!; return c.compactions === 1 && !c.requested && !c.nudged; })());
// model ignores the nudge and the window keeps filling -> forced compaction without handoff
sent.length = 0;
usage = 25; // first reading after the compaction: well below the threshold
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
usage = 66;
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
usage = 70;
for (const fn of handlers.get("agent_settled") ?? []) await fn({ aborted: false }, ctx);
ok("ignored nudge at 70%: not forced yet (needs threshold+15)", compacts.length === 1);
usage = 80;
for (const fn of handlers.get("agent_settled") ?? []) await fn({ aborted: false }, ctx);
ok("ignored nudge at 80%: forced compaction", compacts.length === 2 && !sent.at(-1)!.msg.content.includes("handoff.md"));


// ---- compaction is a rail: transitions refused while nudged ---------------------------
const s3 = rpiMod.createRun(proj, config, "Rail test", "auto");
ctx.sessionManager.getBranch = () => [{ type: "custom", customType: "orchestra-rpi", data: { runDir: s3.runDir } }];
for (const fn of handlers.get("session_start") ?? []) await fn({}, ctx);
await call("rpi_config", { action: "set_size", size: "small", reason: "x" });
usage = 62;
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("nudged + over threshold: transition refused, points at rpi_compact", r.isError && r.text.includes("rpi_compact"), r.text);
await call("rpi_compact", { handoff: "baseline done, next research" });
for (const fn of handlers.get("agent_settled") ?? []) await fn({ aborted: false }, ctx);
usage = 20; // after compaction
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("after compaction the transition goes through", !r.isError, r.text);
// ineffective compaction (context stays above threshold) disables enforcement instead of looping
usage = 70;
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
await call("rpi_compact", { handoff: "x" });
for (const fn of handlers.get("agent_settled") ?? []) await fn({ aborted: false }, ctx);
usage = 68; // still above after compaction
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
ok("ineffective compaction -> disabled for this run", rpiMod.loadState(s3.runDir)!.context!.disabled === true);
fs.writeFileSync(path.join(s3.runDir, "research/idea-1.md"), "x".repeat(300));
r = await call("rpi_transition", { to: "research_review", reason: "done" });
ok("disabled: transitions no longer refused", !r.isError, r.text);

// ---- token threshold (1M-token windows) -------------------------------------------------
const s4 = rpiMod.createRun(proj, config, "Token cap test", "auto");
ctx.sessionManager.getBranch = () => [{ type: "custom", customType: "orchestra-rpi", data: { runDir: s4.runDir } }];
for (const fn of handlers.get("session_start") ?? []) await fn({}, ctx);
windowSize = 1_000_000;
sent.length = 0;
usage = 12; // 120k tokens of 1M: under both thresholds
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
ok("1M window, 120k tokens: no nudge", sent.length === 0);
usage = 16; // 160k tokens: 16% but over the 150k token limit
for (const fn of handlers.get("turn_end") ?? []) await fn({}, ctx);
ok("1M window, 160k tokens: nudged by the token limit", sent.length === 1 && /160k tokens/.test(sent[0].msg.content), JSON.stringify(sent.at(-1)?.msg.content));
const before = compacts.length;
usage = 17;
for (const fn of handlers.get("agent_settled") ?? []) await fn({ aborted: false }, ctx);
ok("170k tokens (< 1.25 x limit): not forced yet", compacts.length === before);
usage = 19; // 190k > 187.5k
for (const fn of handlers.get("agent_settled") ?? []) await fn({ aborted: false }, ctx);
ok("190k tokens: forced compaction", compacts.length === before + 1);
windowSize = 100_000;

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
