// Tests for the brief check (orchestra/brief.ts): no changes before goal, reason, done and limits.
// Run with: pi/tests/run.sh
const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 600)}` : ""}`);
};
const { registerBrief, missingPoints } = await import(`${RT}/pkg/extensions/orchestra/brief.ts`);
const { childTools } = await import(`${RT}/pkg/extensions/orchestra/shared.ts`);

let tool: any;
let active = ["read", "edit", "write", "task_brief"];
const handlers: Record<string, Function> = {};
let recorded = 0;
const brief = registerBrief(
	{ registerTool: (t: any) => (tool = t), on: (e: string, f: Function) => (handlers[e] = f), getActiveTools: () => active } as any,
	{ recorded: () => void recorded++ },
);
const call = (toolName: string) => handlers.tool_call({ toolName, input: {} }, {});
const record = (p: any) => tool.execute("id", p, undefined, undefined, {});
const good = { goal: "add --quiet", reason: "CI logs are unreadable", done: ["only errors are printed", "tests pass"], limits: ["JSON output unchanged"], assumed: [] };

for (const t of ["edit", "write", "subagent", "ralph_loop"]) ok(`${t} is refused without a brief`, (await call(t))?.block === true);
for (const t of ["read", "bash", "ask_parent", "task_brief"]) ok(`${t} works without a brief`, (await call(t)) === undefined);

let r = await record({ ...good, reason: "  ", limits: [] });
ok("empty points are refused and named", r.isError && /reason, limits/.test(r.content[0].text), r.content[0].text);
r = await record({ ...good, done: ["TBD"] });
ok("a placeholder does not count", r.isError && /definition of done/.test(r.content[0].text));
ok("a refused brief opens nothing", (await call("edit"))?.block === true && brief.current() === undefined && recorded === 0);
ok("a short real answer is not a placeholder", missingPoints({ ...good, limits: ["no limits (user)"] }).length === 0);

r = await record(good);
ok("a complete brief is recorded and numbered", !r.isError && /2\. tests pass/.test(r.content[0].text) && recorded === 1);
ok("then changes are allowed", (await call("edit")) === undefined && (await call("subagent")) === undefined);
await handlers.before_agent_start({ messageType: "custom" });
ok("a nudge or compaction message keeps it", brief.current()?.goal === "add --quiet");
await handlers.before_agent_start({ messageType: "user" });
ok("a new message from the user needs a new brief", brief.current() === undefined && (await call("write"))?.block === true);

process.env.PI_BRIEF = "0";
ok("PI_BRIEF=0 turns the check off", (await call("edit")) === undefined);
delete process.env.PI_BRIEF;
active = ["read", "edit"];
ok("without the task_brief tool nothing is blocked (no dead-lock)", (await call("edit")) === undefined);

ok("subagent tool lists get task_brief and ask_parent", JSON.stringify(childTools(["read", "write"], false)) === '["read","write","ask_parent","task_brief"]' && childTools(["read"], true)!.includes("subagent") && childTools(undefined, true) === undefined);
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
