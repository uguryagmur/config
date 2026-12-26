// Tests for the served context window (extensions/context-window.ts), against a fake server.
// Run with: pi/tests/run.sh
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";

const RT = process.env.RT_DIR!;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
	if (!cond) fail++;
	console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && extra ? `\n      ${extra.slice(0, 600)}` : ""}`);
};
const agent = fs.mkdtempSync(path.join(os.tmpdir(), "ctxwin-"));
process.env.PI_CODING_AGENT_DIR = agent;
delete process.env.PI_OFFLINE;
const { default: ext, servedWindow } = await import(`${RT}/pkg/extensions/context-window.ts`);

let reply: any = { data: [{ id: "other", context_length: 5 }, { id: "gguf-name", aliases: ["Qwen"], meta: { n_ctx: 2000 } }] };
let seenKey = "";
const server = http.createServer((req, res) => {
	seenKey = req.headers.authorization ?? "";
	res.writeHead(seenKey ? 200 : 401).end(JSON.stringify(reply));
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${(server.address() as any).port}/v1`;
const configure = (baseUrl: string) =>
	fs.writeFileSync(path.join(agent, "models.json"), JSON.stringify({ providers: { "qwen-local": { baseUrl, api: "openai-completions", compat: { supportsStore: false }, models: [{ id: "qwen", contextWindow: 1000, maxTokens: 10 }] } } }));
fs.writeFileSync(path.join(agent, "auth.json"), JSON.stringify({ "qwen-local": { type: "api_key", key: "secret" } }));

let registered: any[] = [];
const run = async () => {
	registered = [];
	await ext({ registerProvider: (id: string, c: any) => registered.push([id, c]) } as any);
};
configure(url);
await run();
const m = registered[0]?.[1].models[0];
ok("the server's window replaces the configured one, found by alias", registered[0]?.[0] === "qwen-local" && m.contextWindow === 2000, JSON.stringify(registered));
ok("the other fields and the compat flags are kept", m?.maxTokens === 10 && m.compat.supportsStore === false);
ok("the stored key is sent", seenKey === "Bearer secret");
reply = { data: [{ id: "qwen", context_length: 1000 }] };
await run();
ok("same number: models.json stays as it is", registered.length === 0);
reply = { data: [{ id: "qwen" }] };
await run();
ok("no number reported: nothing changes", registered.length === 0);
server.close();
server.closeAllConnections();
await run();
ok("no server: nothing changes, no error", registered.length === 0);
ok("vLLM's field name works too", servedWindow({ data: [{ id: "a", max_model_len: 7 }] }, "a") === 7 && servedWindow({}, "a") === undefined);
fs.rmSync(agent, { recursive: true, force: true });
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
if (fail) process.exit(1);
