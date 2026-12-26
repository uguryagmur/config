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
const modelSwitches: string[] = [];
const thinkingSwitches: string[] = [];
const available = ["anthropic/claude-sonnet-5-5", "anthropic-api/claude-sonnet-5-5", "anthropic-api/claude-opus-5-5", "deepseek/deepseek-flash", "anthropic/claude-opus-5-5"];
const pi: any = {
	registerTool: (t: any) => tools.set(t.name, t),
	registerCommand: () => {},
	registerShortcut: () => {},
	registerEntryRenderer: () => {},
	appendUsage: () => {},
	setModel: async (m: any) => {
		modelSwitches.push(`${m.provider}/${m.id}`);
		return true;
	},
	setThinkingLevel: (l: string) => thinkingSwitches.push(l),
	getThinkingLevel: () => "high",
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
// UI mock: select() picks the first option starting with the next queued answer; editor() returns queued feedback.
const ui: any = {
	answers: [] as string[],
	feedback: [] as string[],
	notify: () => {},
	setWidget: () => {},
	select: async (_t: string, options: string[]) => {
		const want = ui.answers.shift();
		return options.find((o) => want && o.startsWith(want));
	},
	editor: async () => ui.feedback.shift() ?? "",
	confirm: async () => true,
};
const ctx: any = {
	cwd: proj,
	hasUI: false,
	isProjectTrusted: () => false,
	getContextUsage: () => ({ tokens: (usage * windowSize) / 100, contextWindow: windowSize, percent: usage }),
	compact: (o: any) => {
		compacts.push(o);
		o.onComplete?.({});
	},
	ui,
	sessionManager: { getBranch: () => [] },
	isIdle: () => true,
	modelRegistry: {
		find: (provider: string, id: string) => ({ provider, id }),
		getAvailable: () => available.map((m) => ({ provider: m.split("/")[0], id: m.split("/")[1] })),
	},
	model: { provider: "deepseek", id: "deepseek-flash" },
	thinkingLevel: "high",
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
const handoff = fs.readFileSync(path.join(s2dir, "handoff.md"), "utf8");
ok("rpi_compact writes handoff.md", handoff.includes("batch b3"), r.text);
ok("with the state from the run and git", handoff.includes("## State (from the run and git)") && handoff.includes("Uncommitted:") && handoff.includes("Review budgets used"), handoff);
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

// ---- discovery: frame, locked preregistrations, audits, go / no-go ----------------------
usage = 10;
const attach = (st: any) => {
	ctx.sessionManager.getBranch = () => [{ type: "custom", customType: "orchestra-rpi", data: { runDir: st.runDir } }];
	return Promise.all((handlers.get("session_start") ?? []).map((fn) => fn({}, ctx)));
};
const d = rpiMod.createRun(proj, config, "Find a strategy", "auto");
await attach(d);
const D = (f: string) => path.join(d.runDir, "discovery", f);
const W = (f: string, body: string) => fs.writeFileSync(D(f), body);
const ld = () => rpiMod.loadState(d.runDir)!;
const pad = (t: string) => `${t}\n${"Detailed text so the document counts as written. ".repeat(6)}\n`;
r = await call("rpi_transition", { to: "discover", reason: "go" });
ok("discover refused for non-discovery size", r.isError && r.text.includes("size discovery"), r.text);
r = await call("rpi_config", { action: "set_size", size: "discovery", reason: "the strategy is unknown" });
ok("set_size discovery: budget 1 extra round, discovery dir", !r.isError && ld().budgets.discovery === 1 && fs.existsSync(D("")), r.text);
r = await call("rpi_transition", { to: "research", reason: "skip" });
ok("discovery task cannot skip to research", r.isError && r.text.includes("discover"), r.text);
W("frame.md", pad("# Frame\n## Goal\nx"));
r = await call("rpi_transition", { to: "discover", reason: "framed" });
ok("frame without test protocol / kill criteria refused", r.isError && r.text.includes("Kill criteria"), r.text);
W("frame.md", pad("# Frame\n## Test protocol\nholdout 2025\n## Kill criteria\nCLV <= 0"));
r = await call("rpi_transition", { to: "discover", reason: "framed" });
ok("baseline -> discover with a frame", !r.isError && ld().stage === "discover" && ld().discovery?.round === 1 && r.text.includes("## discover"), r.text);
r = await call("rpi_transition", { to: "experiment", reason: "screened" });
ok("experiment refused without dossier/ideas/shortlist", r.isError && r.text.includes("shortlist.md"), r.text);
for (const f of ["dossier.md", "ideas.md", "shortlist.md"]) W(f, pad(`# ${f}`));
r = await call("rpi_transition", { to: "experiment", reason: "screened" });
ok("discover -> experiment", !r.isError && r.text.includes("## experiment"), r.text);
const dataLock = () => call("rpi_config", { action: "preregister", ids: ["I-01"] });
const sums = (...files: string[]) => fs.writeFileSync(D("data/SHA256SUMS"), execFileSync("sha256sum", files, { cwd: D("data"), encoding: "utf8" }));
r = await dataLock();
ok("nothing is locked without the shared data", r.isError && r.text.includes("data/CARD.md"), r.text);
fs.mkdirSync(D("data/raw"), { recursive: true });
W("data/CARD.md", pad("# Data card\nData: shared\nLoader: loader.py"));
r = await dataLock();
ok("the card must say where the holdout is", r.isError && r.text.includes("Holdout: separate"), r.text);
W("data/CARD.md", pad("# Data card\nData: shared\nHoldout: none\nLoader: loader.py"));
W("data/loader.py", "def load(): ...\n");
W("data/raw/odds.csv", "a,b\n1,2\n");
sums("loader.py");
r = await dataLock();
ok("... nor without listed data files and an audit", r.isError && r.text.includes("no data file") && r.text.includes("not audited"), r.text);
sums("loader.py", "raw/odds.csv");
W("audit-data.md", "Audit: flawed\n");
r = await dataLock();
ok("... nor with a flawed audit", r.isError && r.text.includes("flawed"), r.text);
W("audit-data.md", "Audit: clean\n");
W("data/raw/odds.csv", "a,b\n1,3\n");
r = await dataLock();
ok("... nor when a file does not match its checksum", r.isError && r.text.includes("raw/odds.csv does not match"), r.text);
W("data/raw/odds.csv", "a,b\n1,2\n");
r = await call("rpi_config", { action: "preregister", ids: ["I-01"] });
ok("preregister refused without the file", r.isError && r.text.includes("prereg-I-01.md"), r.text);
W("prereg-I-01.md", pad("# Prereg I-01\nkill if CLV <= 0"));
W("prereg-I-02.md", pad("# Prereg I-02\nkill if CLV <= 0"));
r = await call("rpi_config", { action: "preregister", ids: ["I-01", "I-02"] });
ok("preregister locks both + writes prereg.lock", !r.isError && Object.keys(ld().discovery!.sealed).length === 2 && fs.readFileSync(D("prereg.lock"), "utf8").split("\n").filter(Boolean).length === 2, r.text);
r = await call("rpi_config", { action: "preregister", ids: ["I-01"] });
ok("second lock of the same id refused", r.isError && r.text.includes("already locked"), r.text);
W("results-I-01.md", "# Results I-01\nVerdict: pass\n");
W("results-I-02.md", "# Results I-02\n**Verdict:** kill\nVariants tried: 6\n");
W("results-I-03.md", "# Results I-03\nVerdict: pass\n");
W("decision.md", "# Decision\nDecision: go\nChosen: I-01\n");
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("go refused: unlocked result, missing audit, missing red team", r.isError && r.text.includes("results-I-03.md has no locked") && r.text.includes("audit-I-01.md") && r.text.includes("redteam-I-01.md"), r.text);
fs.rmSync(D("results-I-03.md"));
W("prereg-I-03.md", pad("late"));
r = await call("rpi_config", { action: "preregister", ids: ["I-03"] });
ok("preregister refused once results exist", !r.isError || r.text.includes("Refused"), r.text);
W("audit-I-01.md", "Audit: clean\n");
W("redteam-I-01.md", "Red team: fatal\n");
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("go refused when the red team found it fatal", r.isError && r.text.includes("fatal"), r.text);
W("redteam-I-01.md", "Red team: weakened\n");
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("go refused without the counts of the results files", r.isError && r.text.includes("results-I-01.md needs a \"Variants tried") && r.text.includes("p-value"), r.text);
W("results-I-01.md", "# Results I-01\nVerdict: pass\nVariants tried: 4\n**p-value:** 0.03\n");
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("go refused when the result is not significant after counting both ideas (0.03 x 2)", r.isError && r.text.includes('"Corrected p: 0.06"') && r.text.includes("not significant") && r.text.includes("2 ideas, 10 variants"), r.text);
W("results-I-01.md", "# Results I-01\nVerdict: pass\nVariants tried: 4\n**p-value:** 0.01\n");
W("decision.md", "# Decision\nDecision: go\nChosen: I-01\nCorrected p: 0.01\n");
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("go refused when the decision states the uncorrected p", r.isError && r.text.includes('"Corrected p: 0.02"') && !r.text.includes("not significant"), r.text);
W("decision.md", "# Decision\nDecision: go\nChosen: I-01\nCorrected p: 0.02\n");
W("frame.md", pad("# Frame\nAlpha: 0.5\n## Test protocol\nholdout 2025\n## Kill criteria\nCLV <= 0"));
ok("alpha is fixed with the first lock", ld().discovery!.alpha === 0.05);
ok("the summary shows how much was tried", rpiMod.summary(ld()).includes("Tests so far: 2 ideas, 10 variants; best corrected p: 0.02 (I-01)"), rpiMod.summary(ld()));
const original = fs.readFileSync(D("prereg-I-01.md"), "utf8");
W("prereg-I-01.md", original.replace("CLV <= 0", "CLV <= -1"));
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("go refused when a locked preregistration changed", r.isError && r.text.includes("changed after it was locked"), r.text);
W("prereg-I-01.md", original);
ok("the data files are locked with the first preregistration", Object.keys(ld().discovery!.data!.sums).sort().join() === "loader.py,raw/odds.csv");
W("data/raw/odds.csv", "a,b\n9,9\n");
sums("loader.py", "raw/odds.csv");
r = await call("rpi_transition", { to: "research", reason: "go" });
ok("go refused when the data changed after the lock, even with new checksums", r.isError && r.text.includes("raw/odds.csv changed after it was locked"), r.text);
W("data/raw/odds.csv", "a,b\n1,2\n");
W("data/raw/extra.csv", "c\n5\n");
sums("loader.py", "raw/odds.csv", "raw/extra.csv");
W("prereg-I-04.md", pad("# Prereg I-04"));
r = await call("rpi_config", { action: "preregister", ids: ["I-04"] });
ok("a later lock may add data files", !r.isError && "raw/extra.csv" in ld().discovery!.data!.sums, r.text);
const verify = (() => { try { return execFileSync("bash", [path.join(RT, "pkg/skills/idea-discovery/scripts/prereg.sh"), "verify", D("")], { encoding: "utf8" }); } catch (e: any) { return `FAILED ${e.stdout}`; } })();
ok("prereg.sh verify accepts the tool's lock file", verify.includes("✓"), verify);
r = await call("rpi_transition", { to: "discover", reason: "another round" });
ok("next round refused without graveyard.md", r.isError && r.text.includes("graveyard.md"), r.text);
W("graveyard.md", pad("- I-02 killed: CLV negative"));
r = await call("rpi_transition", { to: "discover", reason: "another round" });
ok("experiment -> discover: round 2, budget used", !r.isError && ld().discovery!.round === 2 && ld().used.discovery === 1, r.text);
await call("rpi_transition", { to: "experiment", reason: "screened again" });
r = await call("rpi_transition", { to: "discover", reason: "third round" });
ok("third round refused: discovery budget used up", r.isError && r.text.includes("discovery budget"), r.text);
r = await call("rpi_transition", { to: "done", reason: "no-go" });
ok("done refused while decision.md says go", r.isError && r.text.includes("says go"), r.text);
r = await call("rpi_transition", { to: "research", reason: "go: build I-01" });
ok("go -> research, chosen recorded", !r.isError && ld().stage === "research" && ld().discovery!.chosen === "I-01", r.text);
r = await call("rpi_status", {});
ok("status shows the discovery line", r.text.includes("Discovery: round 2") && r.text.includes("chosen: I-01"), r.text);

// human mode: no-go needs the discovery gate
const h = rpiMod.createRun(proj, config, "Find another strategy", "human");
await attach(h);
const H = (f: string, body: string) => fs.writeFileSync(path.join(h.runDir, "discovery", f), body);
await call("rpi_config", { action: "set_size", size: "discovery", reason: "x" });
H("frame.md", pad("## Test protocol\nx\n## Kill criteria\ny"));
await call("rpi_transition", { to: "discover", reason: "framed" });
for (const f of ["dossier.md", "ideas.md", "shortlist.md"]) H(f, pad(f));
await call("rpi_transition", { to: "experiment", reason: "nothing testable" });
H("decision.md", "Decision: no-go\n");
r = await call("rpi_transition", { to: "done", reason: "no edge" });
ok("human mode: no-go needs the discovery gate", r.isError && r.text.includes("rpi_gate"), r.text);
r = await call("rpi_gate", { gate: "discovery", summary: "no idea survived" });
ok("human mode without a UI: the gate refuses instead of approving", r.isError && !rpiMod.loadState(h.runDir)!.approvals.discovery, r.text);
ctx.hasUI = true;
ui.answers.push("✓ Approve");
r = await call("rpi_gate", { gate: "discovery", summary: "no idea survived" });
ctx.hasUI = false;
r = await call("rpi_transition", { to: "done", reason: "no edge" });
ok("after the gate: no-go -> done", !r.isError && rpiMod.loadState(h.runDir)!.status === "done", r.text);

// Holm, against the textbook example p = 0.01, 0.04, 0.03, 0.005
{
	const mt = await import(`${RT}/pkg/skills/idea-discovery/scripts/multiple-testing.mjs`);
	const dir = path.join(RT, "holm");
	fs.mkdirSync(dir, { recursive: true });
	[0.01, 0.04, 0.03, 0.005].forEach((p, i) => fs.writeFileSync(path.join(dir, `results-${i}.md`), `Verdict: pass\nVariants tried: 2\np-value: ${p}\n`));
	const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
	const by = Object.fromEntries(mt.analyze(dir).ideas.map((x: any) => [x.id, x]));
	ok("Holm: 0.03, 0.06, 0.06, 0.02", near(by[0].corrected, 0.03) && near(by[1].corrected, 0.06) && near(by[2].corrected, 0.06) && near(by[3].corrected, 0.02), JSON.stringify(by));
	ok("strict: times all 8 variants", near(by[0].strict, 0.08) && near(by[3].strict, 0.04));
	fs.writeFileSync(path.join(dir, "results-4.md"), "Verdict: kill\nVariants tried: 1\n");
	ok("a killed idea without a p-value still counts as a test", near(mt.analyze(dir).ideas.find((x: any) => x.id === "3").corrected, 0.025));
	fs.writeFileSync(path.join(dir, "results-5.md"), "Verdict: pass\nVariants tried: 1\np-value: <0.01\n");
	ok("a p-value that is no number is a problem", mt.analyze(dir).problems.some((x: string) => x.includes("results-5.md")));
	const cli = execFileSync("node", [path.join(RT, "pkg/skills/idea-discovery/scripts/multiple-testing.mjs"), path.join(d.runDir, "discovery")], { encoding: "utf8" });
	ok("the script prints the table", cli.includes("| I-01 | pass | 4 | 0.01 | 0.02 | 0.1 | yes, if the holdout was untouched |"), cli);
}

// runs created before the discovery gate existed still load
const old = JSON.parse(fs.readFileSync(path.join(s2.runDir, "state.json"), "utf8"));
delete old.used.discovery;
delete old.budgets.discovery;
fs.writeFileSync(path.join(s2.runDir, "state.json"), JSON.stringify(old));
const reloaded = rpiMod.loadState(s2.runDir)!;
ok("old state.json: discovery gate filled in", reloaded.used.discovery === 0 && reloaded.budgets.discovery === 0 && /discovery 0\/0/.test(rpiMod.summary(reloaded)));

// ---- review fixes: gates, edges, replan budgets, run ids, sizing, state files -----------
const g = rpiMod.createRun(proj, config, "Gate test", "human");
await attach(g);
const lg = () => rpiMod.loadState(g.runDir)!;
const go = (to: string, extra: any = {}) => call("rpi_transition", { to, reason: "test", ...extra });
await call("rpi_config", { action: "set_size", size: "small", reason: "x" });
await go("research");
fs.writeFileSync(path.join(g.runDir, "research/idea-1.md"), "x".repeat(300));
await go("research_review");
await go("idea_check", { idea_title: "A", idea_reasoning: "simplest" });
ctx.hasUI = true;
ui.answers.push("✓ Approve");
await call("rpi_gate", { gate: "research", summary: "s" });
await go("plan");
await call("rpi_config", { action: "set_phases", phases: [{ name: "p1", goal: "g" }] });
await go("plan_review");
ui.answers.push("✓ Approve");
await call("rpi_gate", { gate: "plan", summary: "s" });
ok("plan approved", lg().approvals.plan?.decision === "approve");
ui.answers.push("✎ Revise"); ui.feedback.push("split phase 1");
await call("rpi_gate", { gate: "plan", summary: "s again" });
ok("a later revise drops the earlier plan approval", !lg().approvals.plan && lg().humanRequest?.decision === "revise");
r = await go("implement");
ok("forward refused while the user's revise is pending", r.isError && r.text.includes("asked for"), r.text);
r = await go("plan");
ok("the requested loop is free and clears the request", !r.isError && lg().used.plan_review === 0 && !lg().humanRequest, r.text);
await go("plan_review");
ui.answers.push("↺ Back to research");
await call("rpi_gate", { gate: "plan", summary: "s" });
r = await go("research");
ok("plan_review -> research exists (back:research), free", !r.isError && lg().stage === "research" && lg().used.plan_review === 0 && !lg().idea, r.text);
await go("research_review");
await go("idea_check", { idea_title: "B", idea_reasoning: "r" });
ui.answers.push("↺ Research again");
await call("rpi_gate", { gate: "research", summary: "s" });
r = await go("research");
ok("idea_check -> research exists (new direction), free even with idea_check budget 0", !r.isError && lg().used.idea_check === 0, r.text);
ctx.hasUI = false;
// replan resets per-phase rework budgets
g.mode = "auto";
const st = lg(); st.mode = "auto"; rpiMod.saveState(st);
await attach(g);
await go("research_review");
await go("idea_check", { idea_title: "B", idea_reasoning: "r" });
await call("rpi_gate", { gate: "research", summary: "s" });
await go("plan");
await call("rpi_config", { action: "set_phases", phases: [{ name: "p1", goal: "g" }] });
await go("plan_review");
await call("rpi_gate", { gate: "plan", summary: "s" });
await go("implement");
await go("implement_review");
await go("implement", { verdict: "changes" });
await go("implement_review");
ok("phase 1 used its rework", lg().phaseReworks["1"] === 1);
await go("plan");
await call("rpi_config", { action: "set_phases", phases: [{ name: "new p1", goal: "g" }] });
ok("set_phases resets the per-phase rework counters", Object.keys(lg().phaseReworks).length === 0);
r = await call("rpi_config", { action: "set_size", size: "discovery", reason: "late" });
ok("set_size discovery refused after the baseline", r.isError && r.text.includes("baseline"), r.text);
// run ids never collide
const c1 = rpiMod.createRun(proj, config, "Same task", "auto");
const c2 = rpiMod.createRun(proj, config, "Same task", "auto");
ok("same task, same minute: distinct run dirs", c1.runDir !== c2.runDir && fs.readFileSync(path.join(c1.runDir, "task.md"), "utf8").includes(c1.id));
ok("state.json written atomically (no .tmp left)", !fs.existsSync(path.join(c1.runDir, "state.json.tmp")));
const bad = JSON.parse(fs.readFileSync(path.join(c2.runDir, "state.json"), "utf8"));
bad.stage = "nonsense";
fs.writeFileSync(path.join(c2.runDir, "state.json"), JSON.stringify(bad));
ok("unknown stage in state.json -> not loaded (no crash later)", rpiMod.loadState(c2.runDir) === undefined);
// bold values in required lines
const bd = rpiMod.createRun(proj, config, "Bold", "auto");
fs.mkdirSync(path.join(bd.runDir, "discovery"), { recursive: true });
const bst = rpiMod.loadState(bd.runDir)!;
bst.discovery = { round: 1, sealed: {} };
fs.writeFileSync(path.join(bd.runDir, "discovery/results-x.md"), "Verdict: **pass**\n");
ok("'Verdict: **pass**' is read as pass (needs an audit)", rpiMod.discoveryProblems(bst).some((p: string) => p.includes("audit-x.md")));
// stage cards and role prompts get absolute skill paths
await attach(c1);
r = await call("rpi_status", {});
ok("stage card: skills/ paths are absolute", r.text.includes(`${RT}/pkg/skills/repo-map/scripts/repo-map.mjs`) && !/[\s`(]skills\/repo-map/.test(r.text), r.text.slice(0, 300));
const shared = await import(`${RT}/pkg/extensions/orchestra/shared.ts`);
ok("withSkillPaths: pi/skills and skills, not URLs or other dirs", shared.withSkillPaths("see `pi/skills/a/b.md` and skills/c/d, not foo/skills/e/ or https://x/skills/f/") === `see \`${RT}/pkg/skills/a/b.md\` and ${RT}/pkg/skills/c/d, not foo/skills/e/ or https://x/skills/f/`);
// a model that declines or fails before any work: fallback once, otherwise fail with the reason
{
	const { ChildAgent } = await import(`${RT}/pkg/extensions/orchestra/runner.ts`);
	const make = (fallbackModels: string[]) => {
		const c = new ChildAgent({ role: { name: "worker" }, crumb: "x", label: "w", task: "t", model: "anthropic/claude-opus-5-6", fallbackModels } as any) as any;
		c.spawned = 0;
		c.spawnChild = () => c.spawned++;
		c.handleLine(JSON.stringify({ type: "message_end", message: { role: "assistant", provider: "anthropic", model: "claude-opus-5-6", content: [], stopReason: "error", errorMessage: "The model refused to complete the request" } }));
		return c;
	};
	let c = make(["anthropic/claude-sonnet-5-6"]);
	ok("declined before any work: retried with the fallback, reason in the notes", c.retryWithFallback(c.error) && c.spawned === 1 && c.opts.model.endsWith("sonnet-5-6") && c.notes[0].includes("refused"), c.notes[0]);
	ok("... only once", !c.retryWithFallback("The model refused to complete the request"));
	c = make([]);
	ok("no fallback configured: not retried, the reason is kept", !c.retryWithFallback(c.error) && c.spawned === 0 && c.error.includes("refused") && c.modelError);
	c = make(["anthropic/claude-sonnet-5-6"]);
	c.toolCalls = 1;
	ok("declined after work was done: not retried", !c.retryWithFallback(c.error));
}
// model fallbacks
const sub = await import(`${RT}/pkg/extensions/orchestra/subagent.ts`);
const fb = { ...config, fallbacks: { "google/g": "anthropic/s", "anthropic/s": "google/g", "anthropic/f": "anthropic/o", "anthropic/o": "anthropic/s" } };
ok("fallback chain follows the map without cycles", JSON.stringify(sub.fallbackChain(fb, "anthropic/f")) === JSON.stringify(["anthropic/o", "anthropic/s", "google/g"]) && JSON.stringify(sub.fallbackChain(fb, "google/g")) === JSON.stringify(["anthropic/s"]));
const runner = await import(`${RT}/pkg/extensions/orchestra/runner.ts`);
ok("provider errors are recognised (Gemini 402, auth), task errors are not", runner.PROVIDER_ERROR.test('{"code":402,"message":"Your prepayment credits are depleted."}') && runner.PROVIDER_ERROR.test("No API key found for anthropic") && !runner.PROVIDER_ERROR.test("tests failed: 3 of 40"));

// ---- costs per role ---------------------------------------------------------------------
const cr = rpiMod.createRun(proj, config, "Cost test", "auto");
await attach(cr);
const t0 = Date.parse(rpiMod.loadState(cr.runDir)!.createdAt);
const asst = (cost: number, dt: number, model = "claude-sonnet-5-5") => ({ type: "message", message: { role: "assistant", provider: "anthropic", model, usage: { cost: { total: cost } }, timestamp: t0 + dt } });
const runEntry = { type: "custom", customType: "orchestra-rpi", data: { runDir: cr.runDir } };
// cache warming is the orchestrator's cost; subagent usage entries are not (they are in costs.jsonl)
const used = (kind: string, cost: number, dt: number) => ({ type: "usage", kind, provider: "anthropic", model: "claude-sonnet-5-5", usage: { cost: { total: cost } }, timestamp: new Date(t0 + dt).toISOString() });
ctx.sessionManager.getBranch = () => [asst(9, -60_000), runEntry, asst(0.5, 1000), used("subagent", 1.65, 1500), used("cache_warm", 0.05, 1600), asst(0.2, 2000)];
fs.writeFileSync(path.join(cr.runDir, "costs.jsonl"), [
	{ role: "strategist", model: "anthropic/claude-fable-5-2", status: "completed", cost: 1.5 },
	{ role: "experimenter", model: "deepseek/deepseek-flash", status: "completed", cost: 0.1 },
	{ role: "experimenter", model: "deepseek/deepseek-flash", status: "failed", cost: 0.05 },
].map((x) => JSON.stringify(x)).join("\n") + "\n");
r = await call("rpi_status", {});
const cs = rpiMod.loadState(cr.runDir)!.costs!;
ok("orchestrator cost: only messages after the run started", Math.abs(cs.orchestrator - 0.75) < 1e-9 && cs.models.includes("anthropic/claude-sonnet-5-5"), JSON.stringify(cs));
ok("status shows the cost line, most expensive first", /Cost so far: \$2\.40 \(strategist \$1\.50, orchestrator \$0\.75, experimenter \$0\.15\)/.test(r.text), r.text);
await call("rpi_status", {});
ok("no double counting on repeated reads", Math.abs(rpiMod.loadState(cr.runDir)!.costs!.orchestrator - 0.75) < 1e-9);
ctx.sessionManager.getBranch = () => [asst(9, -60_000), runEntry, asst(0.5, 1000), asst(0.25, 2000), asst(0.25, 3000, "claude-opus-5-5")];
const table = rpiMod.costTable(rpiMod.loadState(cr.runDir)!);
ok("cost table: roles, models, failed tasks, shares, total", table.includes("| strategist | anthropic/claude-fable-5-2 | 1 | $1.500 | 63% |") && table.includes("| experimenter | deepseek/deepseek-flash | 2 (1 failed) | $0.150 |") && table.includes("**$2.400**"), table);
await call("rpi_config", { action: "set_size", size: "small", reason: "x" });
await go("research");
fs.writeFileSync(path.join(cr.runDir, "research/idea-1.md"), "x".repeat(300));
await go("research_review");
await go("idea_check", { idea_title: "A", idea_reasoning: "r" });
await call("rpi_gate", { gate: "research", summary: "s" });
await go("plan");
await call("rpi_config", { action: "set_phases", phases: [{ name: "p1", goal: "g" }] });
await go("plan_review");
await call("rpi_gate", { gate: "plan", summary: "s" });
await go("implement");
await go("implement_review");
await go("final_review", { verdict: "pass" });
r = await go("done");
ok("done: cost table in the result and in costs.md (new orchestrator messages included)", r.text.includes("## Costs") && fs.readFileSync(path.join(cr.runDir, "costs.md"), "utf8").includes("anthropic/claude-opus-5-5") && /\$2\.650/.test(r.text), r.text.slice(-800));

// ---- /agents: report discovery ------------------------------------------------------------
const reportsMod = await import(`${RT}/pkg/extensions/orchestra/reports.ts`);
fs.mkdirSync(path.join(cr.runDir, "agents"), { recursive: true });
fs.writeFileSync(path.join(cr.runDir, "agents", "20261206-120000-b1-1-worker.md"), `<!-- orchestra-report ${JSON.stringify({ label: "worker#1: fix", role: "worker", status: "failed", model: "deepseek/deepseek-flash", cost: 0.12 })} -->\n# worker#1: fix\n`);
fs.writeFileSync(path.join(cr.runDir, "agents", "b9-1-scout.md"), "# scout#1: old format\n\nbody\n");
const found = reportsMod.findReports(ctx, cr.runDir);
ok("findReports: new and old report formats, metadata parsed", found.some((x: any) => x.label === "worker#1: fix" && x.status === "failed" && x.cost === 0.12) && found.some((x: any) => x.label === "scout#1: old format"), JSON.stringify(found.map((x: any) => x.label)));

// ---- API key only for /rpi: provider swap outside runs, model restored after a run ---------
const cfgApi = { ...config, roles: { reviewer: { model: "anthropic-api/claude-sonnet-5-5" }, planner: { model: "anthropic-api/claude-fable-5-2" } }, providerOutsideRpi: { "anthropic-api": "anthropic" }, fallbacks: { "anthropic-api/claude-fable-5-2": "anthropic-api/claude-opus-5-5", "anthropic-api/claude-opus-5-5": "deepseek/deepseek-flash" } };
const defOf = (name: string) => ({ name, description: "", prompt: "" });
let res = sub.resolveModel(ctx, cfgApi, defOf("reviewer"), {}, false);
ok("outside /rpi: anthropic-api role runs on the subscription provider", res.model === "anthropic/claude-sonnet-5-5", JSON.stringify(res));
res = sub.resolveModel(ctx, cfgApi, defOf("reviewer"), {}, true);
ok("inside /rpi: the API-key provider", res.model === "anthropic-api/claude-sonnet-5-5", JSON.stringify(res));
res = sub.resolveModel(ctx, cfgApi, defOf("planner"), {}, false);
ok("outside /rpi: unavailable model -> fallback chain, swapped too", res.model === "anthropic/claude-opus-5-5" && JSON.stringify(res.fallbacks) === JSON.stringify(["deepseek/deepseek-flash"]), JSON.stringify(res));
res = sub.resolveModel(ctx, cfgApi, defOf("planner"), {}, true);
ok("inside /rpi: fallback chain on the API-key provider", res.model === "anthropic-api/claude-opus-5-5", JSON.stringify(res));
// what the user asks for in the chat wins over orchestra.json; without a request the file decides
res = sub.resolveModel(ctx, cfgApi, defOf("reviewer"), { model: "deepseek/deepseek-flash", thinking: "low" }, true);
ok("chat request: the task's model and thinking win over the role entry in orchestra.json", res.model === "deepseek/deepseek-flash" && res.thinking === "low", JSON.stringify(res));
res = sub.resolveModel(ctx, cfgApi, defOf("reviewer"), { thinking: "low" }, true);
ok("chat request for the thinking level only: model stays the role's", res.model === "anthropic-api/claude-sonnet-5-5" && res.thinking === "low", JSON.stringify(res));
res = sub.resolveModel(ctx, cfgApi, defOf("reviewer"), { model: "anthropic-api/claude-fable-5-2" }, true);
ok("chat request for an unavailable model: its fallback chain is used", res.model === "anthropic-api/claude-opus-5-5", JSON.stringify(res));
// ralph: always the model and thinking level of the current session
res = sub.resolveModel(ctx, { ...cfgApi, roles: { ...cfgApi.roles, ralph: { model: "anthropic-api/claude-opus-5-5", thinking: "max" } }, defaults: { model: "anthropic-api/claude-opus-5-5" } }, defOf("ralph"), {}, false, { inherit: true });
ok("ralph: current session model and thinking, whatever orchestra.json says", res.model === "deepseek/deepseek-flash" && res.thinking === "high", JSON.stringify(res));
res = sub.resolveModel(ctx, cfgApi, defOf("ralph"), { model: "anthropic-api/claude-sonnet-5-5", thinking: "low" }, true, { inherit: true });
ok("ralph: only a request from the chat changes the model", res.model === "anthropic-api/claude-sonnet-5-5" && res.thinking === "low", JSON.stringify(res));
const rs = rpiMod.createRun(proj, config, "Restore test", "auto");
await attach(rs);
const rst = rpiMod.loadState(rs.runDir)!;
rst.restoreModel = { model: "anthropic/claude-sonnet-5-5", thinking: "high" };
rpiMod.saveState(rst);
await attach(rs);
modelSwitches.length = 0;
await call("rpi_config", { action: "set_size", size: "small", reason: "x" });
await go("research");
fs.writeFileSync(path.join(rs.runDir, "research/idea-1.md"), "x".repeat(300));
await go("research_review");
await go("idea_check", { idea_title: "A", idea_reasoning: "r" });
await call("rpi_gate", { gate: "research", summary: "s" });
await go("plan");
await call("rpi_config", { action: "set_phases", phases: [{ name: "p1", goal: "g" }] });
await go("plan_review");
await call("rpi_gate", { gate: "plan", summary: "s" });
await go("implement");
await go("implement_review");
await go("final_review", { verdict: "pass" });
ok("before done: still on the run's model", modelSwitches.length === 0);
await go("done");
ok("done: the session goes back to the chat model and thinking level", modelSwitches.join() === "anthropic/claude-sonnet-5-5" && thinkingSwitches.at(-1) === "high" && !rpiMod.loadState(rs.runDir)!.restoreModel, modelSwitches.join());

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
