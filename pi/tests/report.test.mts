// Tests for the task report (orchestra/report.ts): what it refuses, what git adds, when it appears.
// Run with: pi/tests/run.sh
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 800)}` : ""}`);
};
const { registerTaskReport, reportText, loadMermaid } = await import(`${RT}/pkg/extensions/orchestra/report.ts`);

const repo = fs.mkdtempSync(path.join(os.tmpdir(), "report-"));
const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });
const write = (f: string, s: string) => fs.writeFileSync(path.join(repo, f), s);
git("init", "-q");
for (const f of ["a.txt", "b.txt", "untouched.txt"]) write(f, "one\n");
git("add", "-A");
git("commit", "-qm", "base");
write("untouched.txt", "dirty before the task\n");

let tool: any;
let brief: any;
let busy = false;
const handlers: Record<string, Function> = {};
const entries: any[] = [];
const report = registerTaskReport(
	{
		registerTool: (t: any) => (tool = t),
		registerEntryRenderer: () => {},
		on: (e: string, f: Function) => (handlers[e] = f),
		appendEntry: (type: string, data: any) => entries.push({ type, data }),
		exec: async (cmd: string, args: string[], o: any) => {
			try {
				return { code: 0, stdout: execFileSync(cmd, args, { cwd: o.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }) };
			} catch {
				return { code: 1, stdout: "" };
			}
		},
	} as any,
	{ brief: () => brief, busy: () => busy },
);
const ctx = { cwd: repo, mode: "tui" };
const B = { goal: "add quiet", reason: "noisy logs", done: ["quiet works", "tests pass"], limits: ["JSON unchanged"], assumed: ["warnings are output"] };
const record = async () => {
	brief = B;
	await report.started(ctx);
};
const file = (p: any) => tool.execute("id", p, undefined, undefined, ctx);
const settle = (aborted = false) => handlers.agent_settled({ aborted }, ctx);
const remind = () => handlers.agent_before_settle({ entries: [] }, ctx);
const full = { goals: [{ item: 1, status: "done", note: "checked" }, { item: 2, status: "not done" }], files: [{ path: "a.txt", change: "adds the flag" }], needs: ["decide on warnings"], problems: [{ what: "README not updated", why: "it is generated" }] };

ok("without a brief there is nothing to report", (await file(full)).isError);
await record();
ok("no work yet: no reminder", (await remind()) === undefined);

write("a.txt", "one\ntwo\n");
write("b.txt", "1\n2\n3\n");
git("add", "b.txt");
git("commit", "-qm", "committed during the task");
write("new.txt", "x\ny\n");
const reminder = await remind();
ok("work without a report: one reminder", reminder?.continue === true && reminder.entries[0].customType === "task-report-reminder");
ok("only one", (await remind()) === undefined);

let r = await file({ ...full, goals: [full.goals[0]] });
ok("a goal cannot be left out", r.isError && /Missing: 2/.test(r.content[0].text), r.content[0].text);
r = await file({ ...full, goals: [...full.goals, { item: 3, status: "done" }] });
ok("an invented goal is refused", r.isError && /No such item: 3/.test(r.content[0].text));
ok("a missing page is refused", (await file({ ...full, pages: ["thoughts/reports/x.html"] })).isError);
if (await loadMermaid()) ok("a diagram that does not render is refused", (await file({ ...full, diagram: "not a diagram" })).isError);
ok("pi's Mermaid renderer is found", !!(await loadMermaid()));

r = await file({ ...full, diagram: "```mermaid\nflowchart TD\n  A[in] --> B[out]\n```" });
ok("a complete report is filed", !r.isError, r.content[0].text);
ok("nothing is drawn before the run ends", entries.length === 0);
await settle();
const rep = entries[0]?.data;
const row = (p: string) => rep.files.find((f: any) => f.path === p);
ok("changed, committed and new files are listed; files dirty before are not", JSON.stringify(rep.files.map((f: any) => f.path)) === '["a.txt","b.txt","new.txt"]', JSON.stringify(rep.files));
ok("with line counts and the agent's description", row("a.txt").added === 1 && row("a.txt").change === "adds the flag" && row("b.txt").added === 3 && row("new.txt").added === 2);
ok("a file the agent did not describe stays visible", row("b.txt").change === undefined);

const text = reportText(rep, 100).join("\n");
const order = ["Goals 1/2", "✅ quiet works", "❌ tests pass", "assumed: warnings are output", "Changed files (3)", "(not described)", "Picture", "│ in │", "Needed from you", "👉 decide on warnings", "What went wrong", "README not updated — it is generated"];
ok("order: goals, files, picture, needed, what went wrong", order.every((s, i) => text.indexOf(s) > (i ? text.indexOf(order[i - 1]) : -1)), text);
const narrow = reportText({ ...rep, needs: ["a long request that has to be wrapped onto several lines of a narrow terminal"] }, 40);
ok("long lines wrap under their bullet", narrow.some((l) => l.startsWith("    ") && l.includes("narrow") || l.startsWith("    ") && l.includes("lines")), narrow.join("\n"));

await record();
ok("nothing changed since the last report: no reminder", (await remind()) === undefined);
await settle();
ok("and no report", entries.length === 1);

await record();
write("a.txt", "three\n");
await settle(true);
ok("stopped with Esc: nothing yet", entries.length === 1);
brief = undefined; // the next message of the user drops the brief
await record();
await settle();
ok("a run that ends without a report still shows goals and files", entries[1]?.data.missing === true && entries[1].data.goals[0].status === "not reported" && entries[1].data.files[0].path === "a.txt", JSON.stringify(entries[1]));
ok("and says that the rest is unknown", /unknown: the agent filed no report/.test(reportText(entries[1].data, 80).join("\n")));

await record();
write("a.txt", "four\n");
busy = true;
await settle();
ok("running subagents or an open flow: wait", entries.length === 2 && (await remind()) === undefined);
busy = false;

r = await tool.execute("id", { ...full, files: [] }, undefined, undefined, { cwd: repo, mode: "print" });
ok("without pi's screen the report comes back as text for the answer", /Needed from you/.test(r.content[0].text));
fs.rmSync(repo, { recursive: true, force: true });
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
