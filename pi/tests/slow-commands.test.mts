// Tests for the slow-command reminder. Run with: pi/tests/run.sh
const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean) => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}`);
};
const { default: slow } = await import(`${RT}/pkg/extensions/slow-commands.ts`);
const sent: any[] = [];
let end: Function = () => {};
slow({ on: (_e: string, fn: Function) => (end = fn), sendMessage: (m: any, o: any) => sent.push([m, o]) } as any);
const run = (durationMs: number | undefined, toolName = "bash", id = "claude-opus-5-6", aborted = false) => end({ toolName, durationMs }, { model: { id }, signal: { aborted } });
await run(5000);
await run(undefined);
await run(90000, "subagent");
await run(90000, "bash", "claude-sonnet-5-6");
await run(90000, "bash", "claude-opus-5-6", true);
ok("fast commands, other tools, other models and stopped runs: no reminder", sent.length === 0);
await run(16000);
ok("slow command on Opus 5.6: a hidden reminder before the next step", sent.length === 1 && sent[0][0].display === false && sent[0][1].deliverAs === "steer");
await run(16000);
ok("at most once per minute", sent.length === 1);
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
