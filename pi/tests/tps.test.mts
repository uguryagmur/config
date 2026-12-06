// Tests for the generation-speed meter (orchestra/speed.ts) and the tps footer extension.
// Run with: pi/tests/run.sh
const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 400)}` : ""}`);
};

const { SpeedMeter, isDelta, fmtTps } = await import(`${RT}/pkg/extensions/orchestra/speed.ts`);

// ---- meter -------------------------------------------------------------------------------
const m = new SpeedMeter();
m.request(1000);
m.delta(2500); // first token after 1.5 s
m.delta(3000);
let s = m.end(200, 4500); // 200 tokens in 2 s of streaming
ok("tokens/s counts from the first token, TTFT separate", s?.tps === 100 && s?.ttftMs === 1500, JSON.stringify(s));
m.request(5000);
m.delta(5100);
s = m.end(50, 6100); // 50 tok/s
ok("average is token-weighted (250 tokens / 3 s)", Math.abs(m.average - 250 / 3) < 1e-9 && m.averageTtftMs === 800, `${m.average} ${m.averageTtftMs}`);
m.request(7000);
ok("reply without streamed deltas is not measured", m.end(500, 9000) === undefined);
m.request(10000);
m.delta(10010);
ok("too short (< 0.1 s or < 16 tokens) is not measured", m.end(100, 10050) === undefined && (m.delta(11000), m.end(10, 13000)) === undefined);
ok("averages unchanged by skipped replies", Math.abs(m.average - 250 / 3) < 1e-9);
ok("isDelta: text/thinking/toolcall deltas only", isDelta("text_delta") && isDelta("thinking_delta") && isDelta("toolcall_delta") && !isDelta("text_start") && !isDelta(undefined));
ok("fmtTps", fmtTps(123.4) === "123" && fmtTps(42.26) === "42.3" && fmtTps(undefined) === "-");

// ---- footer extension --------------------------------------------------------------------
const handlers = new Map<string, Function[]>();
const commands = new Map<string, any>();
const pi: any = { on: (ev: string, fn: Function) => handlers.set(ev, [...(handlers.get(ev) ?? []), fn]), registerCommand: (n: string, c: any) => commands.set(n, c) };
const status = new Map<string, string | undefined>();
const notes: string[] = [];
const ctx: any = { hasUI: true, model: { provider: "deepseek", id: "deepseek-flash" }, ui: { setStatus: (k: string, v: string | undefined) => status.set(k, v), notify: (t: string) => notes.push(t) } };
const emit = async (ev: string, event: any = {}) => {
	for (const fn of handlers.get(ev) ?? []) await fn(event, ctx);
};
const { default: tps } = await import(`${RT}/pkg/extensions/tps.ts`);
tps(pi);
await emit("session_start");
await emit("turn_start");
await emit("message_update", { assistantMessageEvent: { type: "text_delta", delta: "Hello" } });
await new Promise((r) => setTimeout(r, 300));
await emit("message_end", { message: { role: "user" } });
ok("user messages do not end a measurement", status.get("tps") === undefined);
await emit("message_end", { message: { role: "assistant", model: "deepseek-flash", usage: { output: 60 } } });
const line = status.get("tps") ?? "";
ok("footer shows tok/s, first token, model average", /^\d+(\.\d)? tok\/s · first token \d\.\ds · deepseek-flash avg \d+(\.\d)?$/.test(line), line);
const rate = Number(line.split(" ")[0]);
ok("measured rate is plausible (60 tokens in ~0.3 s)", rate > 100 && rate < 260, line);
await commands.get("tps").handler("", ctx);
ok("/tps lists the model's averages", notes.at(-1)?.includes("deepseek/deepseek-flash ·") ?? false, notes.at(-1));
await emit("session_start");
ok("new session clears the footer item", status.get("tps") === undefined);

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
