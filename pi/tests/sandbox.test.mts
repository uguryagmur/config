// Tests for the subagents' sandboxed shell (orchestra/sandbox.ts) with the real bwrap in a scratch
// repository. Run with: pi/tests/run.sh
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 900)}` : ""}`);
};
const { Sandbox, hints, registerSandbox } = await import(`${RT}/pkg/extensions/orchestra/sandbox.ts`);

const proj = path.join(RT, "sbx");
const P = (f: string) => path.join(proj, f);
const has = (f: string) => fs.existsSync(P(f));
const text = (f: string) => fs.readFileSync(P(f), "utf8");
const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: proj, encoding: "utf8" });
for (const [f, body] of Object.entries({ "src/a.txt": "a\n", "src/gone.txt": "x\n", "lib/b.txt": "b\n", "lib/c.txt": "c\n", "one.txt": "1\n", ".gitignore": "target/\nthoughts/\n", "thoughts/plan.md": "plan\n" })) {
	fs.mkdirSync(path.dirname(P(f)), { recursive: true });
	fs.writeFileSync(P(f), body);
}
g("init", "-q");
g("add", "-A");
g("commit", "-qm", "init");

const base = { cwd: proj, network: false, writable: [], artifactsDir: "thoughts" };
const make = (owns?: string[], extra = {}) => new Sandbox({ ...base, owns, ...extra });
const probe = make([]);
const why = probe.problem();
probe.dispose();
if (why) {
	console.log(`SKIP: bwrap does not work here (${why})`);
	process.exit(0);
}
const sh = (box: any, command: string) => {
	let out: string;
	try {
		out = execFileSync("bash", ["-c", `${box.wrap(command)} 2>&1`], { cwd: proj, encoding: "utf8" });
	} catch (e: any) {
		out = `EXIT ${e.status} ${e.stdout}`;
	}
	return { out, notes: box.settle().join("\n") };
};

// ---- a task that owns a directory, a new file and a glob ------------------------------------
let box = make(["src/**", "one.txt", "new/result.md", "lib/*.gen"]);
let r = sh(box, "echo more >> src/a.txt; sed -i s/1/2/ one.txt; rm src/gone.txt; mkdir -p new; echo r > new/result.md; echo g > lib/x.gen");
ok("owned paths: edits, sed -i, deletes, new files and globs reach the project", text("src/a.txt") === "a\nmore\n" && text("one.txt") === "2\n" && !has("src/gone.txt") && text("new/result.md") === "r\n" && text("lib/x.gen") === "g\n", r.out + r.notes);
ok("... without a warning", r.notes === "", r.notes);
r = sh(box, "echo bad >> lib/b.txt; rm lib/c.txt; echo bad >> thoughts/plan.md; touch .gitignore");
ok("other files: the project is unchanged", text("lib/b.txt") === "b\n" && has("lib/c.txt") && text("thoughts/plan.md") === "plan\n");
ok("... and the agent is told, also for gitignored thoughts/, not for a mere touch", r.notes.includes("lib/b.txt") && r.notes.includes("lib/c.txt (deleted)") && r.notes.includes("thoughts/plan.md") && !r.notes.includes(".gitignore"), r.notes);
ok("... and bash sees the real file again", sh(box, "cat lib/b.txt lib/c.txt").out === "b\nc\n");
r = sh(box, "mkdir -p target/debug build; echo obj > target/debug/o; echo obj > build/o");
ok("build output stays out of the project", !has("target") && !has("build"));
ok("... is reported unless gitignored", r.notes.includes("build/") && !r.notes.includes("target"), r.notes);
r = sh(box, "cat target/debug/o build/o");
ok("... is still there for the next command, and not reported again", r.out === "obj\nobj\n" && r.notes === "", r.out + r.notes);
r = sh(box, "git status --short; echo x > /tmp/sbx-$$ && rm /tmp/sbx-$$ && echo tmp-ok; touch ~/../nope ; touch /etc/nope");
ok("git and /tmp work, the rest of the disk is read-only", r.out.includes("tmp-ok") && r.out.includes("Read-only file system") && hints(r.out, false).length === 1, r.out);
r = sh(box, "git -c user.email=t@t -c user.name=t commit -qam sneaky");
ok("a commit does not reach the project, and the agent is told", g("log", "--oneline").trim().split("\n").length === 1 && r.notes.includes("git history is unchanged"), r.notes);
ok("exit codes pass through", sh(box, "exit 7").out.startsWith("EXIT 7"));
r = sh(box, "ls /sys/class/net; (exec 3<>/dev/tcp/1.1.1.1/53) 2>&1; echo it\\'s \"quoted\"");
ok("no network, quoting survives", /unreachable/i.test(r.out) && r.out.includes(`it's quoted`), r.out);
const scratch = box.scratch;
box.dispose();
for (let i = 0; i < 50 && fs.existsSync(scratch); i++) await new Promise((res) => setTimeout(res, 50));
ok("the scratch layer is deleted at the end", !fs.existsSync(scratch));

// ---- read-only role, writer without owns, linked worktree -------------------------------------
box = make([]);
r = sh(box, "echo x > src/a.txt; echo y > fresh.txt");
ok("read-only task: nothing changes", text("src/a.txt") === "a\nmore\n" && !has("fresh.txt"));
box.dispose();
box = make(undefined);
r = sh(box, "echo w > lib/w.txt; git add lib/w.txt; git -c user.email=t@t -c user.name=t commit -qm w -- lib/w.txt; echo x > ../outside.txt; echo x > /usr/nope");
ok("writer without owns: the project and its git are writable, the system is not", has("lib/w.txt") && g("log", "--oneline").trim().split("\n").length === 2 && r.out.includes("Read-only"), r.out);
box.dispose();
const wt = path.join(RT, "sbx-wt");
g("worktree", "add", "-q", "--detach", wt);
box = new Sandbox({ ...base, cwd: wt, owns: ["**"] });
r = sh(box, "echo z > lib/b.txt; git add lib/b.txt && git status --short");
ok("linked worktree that is owned completely: git works", r.out.includes("M  lib/b.txt") && text("lib/b.txt") === "b\n", r.out);
box.dispose();
box = new Sandbox({ ...base, cwd: P("lib"), owns: ["b.txt"] });
r = sh(box, "echo sub >> b.txt; echo no >> c.txt");
ok("owns are relative to the task's directory", text("lib/b.txt") === "b\nsub\n" && text("lib/c.txt") === "c\n" && r.notes.includes("lib/c.txt"), r.notes);
box.dispose();

// ---- as the bash tool of a subagent ---------------------------------------------------------
const start = async (env: Record<string, string>, active = ["read", "bash"]) => {
	const handlers = new Map<string, Function>();
	let tool: any;
	for (const [k, v] of Object.entries(env)) process.env[k] = v;
	registerSandbox({ on: (e: string, fn: Function) => handlers.set(e, fn), registerTool: (t: any) => (tool = t), getActiveTools: () => active, getSettings: () => ({}) } as any);
	const ctx: any = { cwd: proj, isProjectTrusted: () => false, sessionManager: { getSessionId: () => "s", getSessionFile: () => undefined } };
	await handlers.get("session_start")?.({}, ctx);
	for (const k of Object.keys(env)) delete process.env[k];
	return { tool, ctx, stop: () => handlers.get("session_shutdown")?.({}, ctx) };
};
ok("the main session keeps its normal shell", (await start({})).tool === undefined);
ok("PI_SANDBOX=0 turns it off", (await start({ PI_ORCHESTRA_DEPTH: "1", PI_SANDBOX: "0" })).tool === undefined);
const c = await start({ PI_ORCHESTRA_DEPTH: "1", PI_ORCHESTRA_ROLE: "rpi-implementer", PI_ORCHESTRA_OWNS: '["src/**"]' });
ok("the tool description names the owned paths and the network", c.tool.description.includes("src/**") && c.tool.description.includes("Network: off"), c.tool.description);
const exec = (command: string) => c.tool.execute("id", { command }, undefined, undefined, c.ctx).then((x: any) => x.content.map((y: any) => y.text).join("\n"), (e: Error) => `THROWN ${e.message}`);
const many = await Promise.all([1, 2, 3, 4].map((i) => exec(`echo ${i} > src/p${i}.txt; echo ${i} >> cache.bin; wc -l < cache.bin`)));
ok("parallel calls take turns and share the scratch layer", [1, 2, 3, 4].every((i) => has(`src/p${i}.txt`)) && many[3].trim().startsWith("4"), many.join("|"));
const failed = await exec("echo x >> one.txt; false");
ok("a failing command still settles and explains", failed.includes("exited with code 1") && failed.includes("[sandbox] Undone") && text("one.txt") === "2\n", failed);
await c.stop();
const n = await start({ PI_ORCHESTRA_DEPTH: "1", PI_ORCHESTRA_ROLE: "gatherer", PI_ORCHESTRA_OWNS: "[]" });
ok("gatherers keep the network", n.tool.description.includes("Network: on"));
await n.stop();

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
