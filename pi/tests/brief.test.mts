// Tests for the brief check (orchestra/brief.ts): no changes before goal, reason, done and limits.
// Run with: pi/tests/run.sh
const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 600)}` : ""}`);
};
const { registerBrief, missingPoints, sources, unsupported } = await import(`${RT}/pkg/extensions/orchestra/brief.ts`);
const { onlyReads, discoverAgents } = await import(`${RT}/pkg/extensions/orchestra/agents.ts`);
const { childTools } = await import(`${RT}/pkg/extensions/orchestra/shared.ts`);

let tool: any;
let active = ["read", "edit", "write", "task_brief"];
const handlers: Record<string, Function> = {};
let recorded = 0;
let canAsk = true;
const user = (text: string) => ({ type: "message", message: { role: "user", content: [{ type: "text", text }] } });
const REQUEST = "Add --quiet, our CI logs are unreadable. Done when only errors are printed. Keep the JSON output unchanged.";
let branch: any[] = [user(REQUEST)];
const ctx = { sessionManager: { getBranch: () => branch } };
const brief = registerBrief(
	{ registerTool: (t: any) => (tool = t), on: (e: string, f: Function) => (handlers[e] = f), getActiveTools: () => active } as any,
	{ recorded: () => void recorded++, canAsk: () => canAsk, readOnly: (input: any) => input.readOnly === true },
);
const project = { cwd: "/tmp/p", isProjectTrusted: () => false };
const call = (toolName: string, file?: string) => handlers.tool_call({ toolName, input: file ? { path: file } : {} }, project);
const record = (p: any) => tool.execute("id", p, undefined, undefined, ctx);
const good = { goal: "add --quiet", reason: "CI logs are unreadable", done: ["only errors are printed", "tests pass"], limits: ["JSON output unchanged"], quotes: { reason: "our CI logs are unreadable", done: "only errors are printed", limits: "Keep the JSON  output unchanged" }, assumed: [] };

for (const t of ["edit", "write", "subagent", "ralph_loop"]) ok(`${t} is refused without a brief`, (await call(t))?.block === true);
for (const t of ["read", "bash", "ask_parent", "task_brief"]) ok(`${t} works without a brief`, (await call(t)) === undefined);

ok("delegating work that only reads needs no brief", (await handlers.tool_call({ toolName: "subagent", input: { readOnly: true } }, project)) === undefined);
const agents = discoverAgents(process.cwd(), false);
const reads = (...tasks: any[]) => onlyReads({ tasks }, agents);
ok("reviewers and scouts only read", reads({ agent: "reviewer" }, { agent: "scout" }), [...agents.keys()].join());
ok("so does a writer that owns nothing", reads({ agent: "worker", owns: [] }));
ok("a writer, an unknown role or no task does not", !reads({ agent: "reviewer" }, { agent: "worker" }) && !reads({ agent: "worker", owns: ["a.ts"] }) && !reads({ agent: "nobody" }) && !reads() && !onlyReads({}, agents));
ok("calls beside task_brief wait for it", tool.executionMode === "sequential");
ok("a handoff can be written without a brief", (await call("write", "thoughts/handoffs/2026-01-01-x.md")) === undefined);
ok("nothing else near it", (await call("write", "thoughts/handoffs/../plan.md"))?.block === true && (await call("write", "src/handoffs/x.md"))?.block === true);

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

// invented points: a plausible reason and limits that nobody stated
r = await record({ ...good, quotes: { reason: "the user wants a tidy setup", done: "only errors are printed", limits: "" } });
ok("a quote nobody said, or none, is refused: ask", r.isError && /supports the reason, limits/.test(r.content[0].text) && /ONE ask_parent/.test(r.content[0].text), r.content[0].text);
r = await record({ ...good, quotes: { ...good.quotes, reason: "Add" } });
ok("a fragment that is found anywhere does not count", r.isError);
canAsk = false;
r = await record({ ...good, quotes: { ...good.quotes, limits: "" } });
ok("nobody to ask: recorded, and the extension labels it as assumed", !r.isError && /limits \(nobody could be asked\): JSON output unchanged/.test(brief.current()!.assumed.join()), JSON.stringify(brief.current()));
canAsk = true;

const entry = (message: any) => ({ type: "message", message });
const asked = entry({ role: "assistant", content: [{ type: "text", text: "the logs are probably too noisy" }, { type: "toolCall", id: "q1", name: "ask_parent", arguments: { question: "Is the reason noisy CI logs?", options: ["yes"] } }] });
const answer = (text: string, details = { answeredBy: "user" }) => entry({ role: "toolResult", toolName: "ask_parent", toolCallId: "q1", content: [{ type: "text", text }], details });
const q = { reason: "the reason noisy CI logs", done: "the reason noisy CI logs", limits: "the reason noisy CI logs" };
ok("the agent's own text is no source", unsupported({ ...q, reason: "probably too noisy" }, sources([asked])).includes("reason"));
ok("its question is one once answered", unsupported(q, sources([asked, answer("yes")])).length === 0);
ok("but not when nobody answered", unsupported(q, sources([asked, answer("decide yourself", { answeredBy: "auto" })])).length === 3);
ok("files it read and the project's context files are sources", unsupported({ reason: "text of a file", done: "rule in AGENTS", limits: "rule in AGENTS" }, sources([entry({ role: "toolResult", toolName: "read", content: [{ type: "text", text: "text of a file" }] })], ["a rule in AGENTS.md"])).length === 0);
ok("what it wrote with write is not", unsupported(q, sources([entry({ role: "toolResult", toolName: "write", content: [{ type: "text", text: "the reason noisy CI logs" }] })])).length === 3);

for (const by of ["timeout", "dismissed", "self"]) ok(`a question answered by ${by} supports nothing`, unsupported(q, sources([asked, answer("decide yourself", { answeredBy: by })])).length === 3);
branch = [user(REQUEST), asked, answer("no answer", { answeredBy: "timeout" })];
r = await record({ ...good, quotes: { ...good.quotes, limits: "" } });
ok("after an unanswered question it records the point as assumed", !r.isError && /nobody could be asked/.test(brief.current()!.assumed.join()), r.content[0].text);
branch = [...branch, user(REQUEST)];
ok("a new message can be asked about again", (await record({ ...good, quotes: { ...good.quotes, limits: "" } })).isError);
await handlers.before_agent_start({ messageType: "user", systemPrompt: "x\n- File ownership: You may modify ONLY: src/a.ts.\ny" });
ok("a subagent's ownership line is a limit it can quote", !(await record({ ...good, quotes: { ...good.quotes, limits: "modify ONLY: src/a.ts" } })).isError);
branch = [user(REQUEST)];
await handlers.before_agent_start({ messageType: "user" });

process.env.PI_BRIEF = "0";
ok("PI_BRIEF=0 turns the check off", (await call("edit")) === undefined);
delete process.env.PI_BRIEF;
active = ["read", "edit"];
ok("without the task_brief tool nothing is blocked (no dead-lock)", (await call("edit")) === undefined);

ok("subagent tool lists get task_brief and ask_parent", JSON.stringify(childTools(["read", "write"], false)) === '["read","write","ask_parent","task_brief"]' && childTools(["read"], true)!.includes("subagent") && childTools(undefined, true) === undefined);
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
