// Tests for the cost report (orchestra/costs.ts) and how subagent usage reaches the parent session.
// Run with: pi/tests/run.sh
const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 600)}` : ""}`);
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const c = await import(`${RT}/pkg/extensions/orchestra/costs.ts`);
const { ChildAgent } = await import(`${RT}/pkg/extensions/orchestra/runner.ts`);

const usage = (output: number, cacheRead: number) => ({
	input: 10, output, cacheRead, cacheWrite: 0, totalTokens: 10 + output + cacheRead,
	cost: { input: 0.001, output: output / 1000, cacheRead: cacheRead / 100000, cacheWrite: 0, total: 0.001 + output / 1000 + cacheRead / 100000 },
});

// ---- a child's events -> ledger -----------------------------------------------------------
const child = new ChildAgent({ role: { name: "worker" }, crumb: "main > worker#1", model: "anthropic/claude-sonnet-5-6", task: "t", label: "worker#1" } as any);
const feed = (rec: any) => (child as any).handleLine(JSON.stringify(rec));
const assistant = (out: number, model = "claude-sonnet-5-6") => ({ type: "message_end", message: { role: "assistant", provider: "anthropic", model, content: [{ type: "text", text: "hi" }, { type: "toolCall", name: "bash" }], usage: usage(out, 1000), stopReason: "stop" } });
feed(assistant(100));
feed(assistant(50));
feed({ type: "entry_appended", entry: { type: "usage", kind: "subagent", provider: "qwen-local", model: "qwen", note: "scout abc12345 +7/9 - scout#1: find callers", usage: usage(20, 0) } });
feed({ type: "entry_appended", entry: { type: "usage", kind: "subagent", provider: "qwen-local", model: "qwen", note: "scout deep0001 +1/2 abc12345 scout#1: deeper", usage: usage(5, 0) } });
feed({ type: "entry_appended", entry: { type: "usage", kind: "cache_warm", provider: "anthropic", model: "claude-sonnet-5-6", usage: usage(0, 5000) } });
feed({ type: "compaction_end", result: { usage: usage(30, 0) } });
feed({ type: "entry_appended", entry: { type: "custom", customType: "x" } });
const expected = [usage(100, 1000), usage(50, 1000), usage(20, 0), usage(5, 0), usage(0, 5000), usage(30, 0)].reduce((s, u) => s + u.cost.total, 0);
ok("task total = messages + nested + cache warming + compaction", near(child.usage.cost, expected), `${child.usage.cost} vs ${expected}`);

const appended: any[] = [];
const pi: any = { appendUsage: (r: any) => appended.push({ type: "usage", ...r }) };
c.recordUsage(pi, child.ledger);
ok("one usage entry per role and model", appended.length === 3, JSON.stringify(appended));
ok("nothing is lost on the way to the parent", near(appended.reduce((s, r) => s + r.usage.cost.total, 0), expected));
const nested = appended.find((r) => r.note.startsWith("scout"));
ok("a nested subagent keeps its role, task id, model and turns", nested?.note === `scout abc12345 +7/9 ${child.id} scout#1: find callers` && nested.model === "qwen", JSON.stringify(nested));
c.recordUsage(pi, child.ledger);
ok("a second collection adds nothing (no double counting)", appended.length === 3);
feed(assistant(10));
c.recordUsage(pi, child.ledger);
ok("later work is added as the difference only", appended.length === 4 && near(appended[3].usage.cost.total, usage(10, 1000).cost.total));

const tree = c.callTree(appended);
ok("every call is listed, with its own calls below it", JSON.stringify(tree.map((x: any) => [x.depth, x.label, x.turns, x.tools])) === JSON.stringify([[0, "worker#1", 3, 3], [1, "scout#1: find callers", 7, 9], [2, "scout#1: deeper", 1, 2]]), JSON.stringify(tree));
ok("the calls add up to the subagents' cost", near(tree.reduce((s: number, x: any) => s + x.cost, 0), appended.reduce((s, r) => s + r.usage.cost.total, 0)));
ok("calls whose parent is not in this period are still listed", c.callTree(appended.filter((r) => !r.note.startsWith("worker"))).length === 2);
ok("notes of the first version still work", c.parseNote("scout abc +7").turns === 7 && c.parseNote("scout abc +7").label === "scout");

// ---- event stream: complete lines, and no long pauses in the UI process -----------------------
const { lineReader, isUsedEvent } = await import(`${RT}/pkg/extensions/orchestra/runner.ts`);
const got: string[] = [];
const reader = lineReader((l: string) => got.push(l));
for (const chunk of ["a", "b\nc", "\n\nd", "e\nf"]) reader.push(chunk);
reader.end();
ok("lines survive any chunking", JSON.stringify(got) === JSON.stringify(["ab", "c", "", "de", "f"]), JSON.stringify(got));
ok("ignored events are recognized without parsing", !isUsedEvent('{"type":"agent_end","messages":[') && !isUsedEvent('{"type":"tool_execution_end",') && isUsedEvent('{"type":"message_end",') && isUsedEvent('{"id":"1","type":"response"'));
{
	const huge = `{"type":"agent_end","messages":["${"x".repeat(40 << 20)}"]}\n`;
	const r = lineReader((l: string) => (child as any).handleLine(l));
	const start = performance.now();
	for (let i = 0; i < huge.length; i += 65536) r.push(huge.slice(i, i + 65536));
	const ms = performance.now() - start;
	ok("a 40 MB transcript event takes well under a second (was 4.7 s)", ms < 1000, `${ms.toFixed(0)} ms`);
}

// ---- report --------------------------------------------------------------------------------
const main = (out: number) => ({ type: "message", message: { ...assistant(out).message } });
const user = { type: "message", message: { role: "user", content: "x" } };
const entries: any[] = [user, main(500), user, main(100), ...appended, { type: "usage", kind: "cache_warm", provider: "anthropic", model: "claude-sonnet-5-6", usage: usage(0, 9000) }, { type: "compaction", usage: usage(5, 0) }, main(20)];
const s = c.summarize(entries);
ok("rows: main, each role, cache warming, compaction", ["main", "worker", "scout", "cache warming", "compaction"].every((w) => s.rows.some((r: any) => r.who === w)), JSON.stringify(s.rows.map((r: any) => r.who)));
ok("rows are sorted by cost", s.rows.every((r: any, i: number) => !i || s.rows[i - 1].usage.cost.total >= r.usage.cost.total));
ok("one task reported in two parts is one task", s.rows.find((r: any) => r.who === "worker").tasks === 1);
ok("first report of a session starts at the last user message", c.sinceLastReport(entries).length === entries.length - 3);

const handlers = new Map<string, Function[]>();
const commands = new Map<string, any>();
let renderer: any;
const log: any[] = [...entries];
const api: any = {
	on: (ev: string, fn: Function) => handlers.set(ev, [...(handlers.get(ev) ?? []), fn]),
	registerCommand: (n: string, x: any) => commands.set(n, x),
	registerEntryRenderer: (_t: string, r: any) => (renderer = r),
	appendEntry: (customType: string, data: any) => log.push({ type: "custom", customType, data }),
};
let collected = 0;
c.registerCosts(api, () => collected++);
const notes: string[] = [];
const ctx: any = { hasUI: true, ui: { notify: (t: string) => notes.push(t) }, sessionManager: { getEntries: () => log } };
const settle = async (x = ctx) => {
	for (const ev of ["agent_start", "agent_settled"]) for (const fn of handlers.get(ev) ?? []) await fn({}, x);
};
await settle();
const first = log.at(-1).data;
ok("a request ends with a report, after collecting running subagents", log.at(-1).customType === c.REPORT_TYPE && collected === 1 && first.scope === "request");
ok("session total covers everything", near(first.sessionCost, s.total.cost.total));
const n = log.length;
await settle();
ok("no report when nothing was spent", log.length === n);
await commands.get("cost").handler("", ctx);
ok("/cost reports the whole session", log.at(-1).data.scope === "session" && near(log.at(-1).data.total.cost.total, s.total.cost.total));
log.push(user, main(70));
await settle();
ok("next report: only the new request (and /cost does not cut it short)", near(log.at(-1).data.total.cost.total, usage(70, 1000).cost.total), JSON.stringify(log.at(-1).data.total));
log.push(user, main(70));
const before = log.length;
await settle({ ...ctx, hasUI: false });
ok("no report without a UI (pi -p)", log.length === before);

const theme = { fg: (_c: string, t: string) => t };
for (const width of [40, 70, 95, 140]) {
	const lines = renderer({ data: first }, {}, theme).render(width);
	ok(`rendered lines fit ${width} columns`, lines.every((l: string) => l.replace(/\x1b\[[0-9;]*m/g, "").length <= width), lines.join("\n"));
	if (width >= 95) console.log(lines.join("\n"));
}
const flat = c.reportLines(first, 138).table.join("\n");
ok("the table ends with the footer's total and explains the rest", /this request +\$0\.\d+/.test(flat) && /earlier requests \(\/cost\) +\$0\.5/.test(flat) && flat.includes(`session = footer`) && flat.trimEnd().endsWith(c.money(first.sessionCost)), flat);
const lots = { ...first, calls: Array.from({ length: 30 }, (_, i) => ({ label: `scout#${i}`, depth: 0, model: "a/b", turns: 1, tools: 0, cost: 0.01, tokens: 1 })) };
ok("long lists are shortened until expanded", c.reportLines(lots, 138).table.some((l: string) => l.includes("5 more (Ctrl+O)")) && c.reportLines(lots, 138, true).table.some((l: string) => l.includes("scout#29")));
const { calls: _c, ...old } = first;
ok("reports saved by the previous version still render", c.reportLines(old, 100).table.length > 3);
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
