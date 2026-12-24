/**
 * One subagent = one `pi --mode rpc` child process.
 *
 * The child gets the task as an RPC `prompt`. When it calls `ask_parent`, our
 * extension inside the child opens an `input` dialog titled ASK_MARKER; in RPC
 * mode that arrives here as an `extension_ui_request`, and the parent answers
 * it with an `extension_ui_response`. Every other dialog is cancelled so an
 * unattended child can never hang on a prompt nobody sees.
 */
import { type ChildProcess, spawn } from "node:child_process";
import * as fs from "node:fs";
import { randomUUID } from "node:crypto";
import * as os from "node:os";
import * as path from "node:path";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { Message, Usage } from "@earendil-works/pi-ai";
import type { AgentDef } from "./agents.ts";
import { countToolCalls, type LedgerRow, parseNote, SUBAGENT_KIND, UsageLedger } from "./costs.ts";
import { isDelta, SpeedMeter } from "./speed.ts";
import { ASK_MARKER, ENV, emptyUsage, type Mode, oneLine, type UsageStats } from "./shared.ts";

export type ChildStatus = "pending" | "running" | "waiting" | "completed" | "failed" | "aborted";

export interface ChildQuestion {
	reqId: string;
	question: string;
	context?: string;
	options?: string[];
	from: string;
	askedAt: number;
}

export interface ChildOptions {
	label: string;
	role: AgentDef;
	task: string;
	cwd: string;
	systemPrompt: string;
	model?: string;
	thinking?: ThinkingLevel;
	tools?: string[];
	owns?: string[];
	mode: Mode;
	depth: number;
	crumb: string;
	runDir?: string;
	sessionDir?: string;
	approveProject: boolean;
	delegate: boolean;
	questionTimeoutMs: number;
	taskTimeoutMs: number;
	autoAnswer?: string;
	/** Extra CLI args, e.g. ["-e", <this extension>] when the parent loaded it with -e. */
	extraArgs?: string[];
	/** Models to retry with (in order) when the model fails or declines before doing anything. */
	fallbackModels?: string[];
}

/** Errors that come from the model provider (credits, auth, quota, overload), not from the task. */
export const PROVIDER_ERROR =
	/\b(401|402|403|429|500|502|503|529)\b|credit|quota|billing|prepay|insufficient|rate.?limit|overloaded|api.?key|unauthori[sz]ed|authenticat|permission denied|not available|no model|model not found/i;

// ── event stream ─────────────────────────────────────────────────────────────
// Children print one JSON line per event into this process, which also draws the UI. Some lines
// repeat the whole transcript (agent_end, with every image the child read), so reading them
// naively froze pi for seconds.

/** Splits a stream into lines. Each chunk is scanned once, however long the line gets. */
export function lineReader(onLine: (line: string) => void) {
	let parts: string[] = [];
	return {
		push(chunk: string) {
			let start = 0;
			for (let end = chunk.indexOf("\n"); end >= 0; end = chunk.indexOf("\n", start)) {
				parts.push(chunk.slice(start, end));
				const line = parts.length === 1 ? parts[0] : parts.join("");
				parts = [];
				start = end + 1;
				onLine(line);
			}
			if (start < chunk.length) parts.push(chunk.slice(start));
		},
		end() {
			const line = parts.join("");
			parts = [];
			if (line) onLine(line);
		},
	};
}

const USED_EVENTS = new Set(["response", "message_end", "entry_appended", "compaction_end", "turn_start", "message_update", "tool_execution_start", "agent_settled", "extension_ui_request"]);
/** False for events handleLine ignores, decided without parsing them. */
export function isUsedEvent(line: string): boolean {
	const type = /^\{"type":"([a-z_]+)"/.exec(line)?.[1];
	return type === undefined || USED_EVENTS.has(type);
}

// ── global concurrency limit (per pi process) ────────────────────────────────

let running = 0;
const queue: Array<() => void> = [];
export let concurrencyLimit = 4;
export function setConcurrencyLimit(n: number) {
	concurrencyLimit = Math.max(1, n);
	while (running < concurrencyLimit && queue.length) {
		running++;
		queue.shift()!();
	}
}
function acquire(): Promise<void> {
	if (running < concurrencyLimit) {
		running++;
		return Promise.resolve();
	}
	return new Promise((resolve) => queue.push(resolve));
}
function release() {
	running = Math.max(0, running - 1);
	const next = queue.shift();
	if (next) {
		running++;
		next();
	}
}

/** Spawn pi the same way the current process was started. */
function piInvocation(args: string[]): { command: string; args: string[] } {
	const script = process.argv[1];
	const bunVirtual = script?.startsWith("/$bunfs/root/") || /^[A-Za-z]:[\\/]~BUN[\\/]root[\\/]/.test(script ?? "");
	if (script && !bunVirtual && fs.existsSync(script)) return { command: process.execPath, args: [script, ...args] };
	const exec = path.basename(process.execPath).toLowerCase();
	if (!/^(node|bun)(\.exe)?$/.test(exec)) return { command: process.execPath, args };
	return { command: "pi", args };
}

export function describeToolCall(name: string, args: Record<string, unknown>): string {
	const p = (args.path ?? args.file_path ?? "") as string;
	switch (name) {
		case "bash":
			return `$ ${oneLine(String(args.command ?? ""), 70)}`;
		case "read":
		case "edit":
		case "write":
		case "ls":
			return `${name} ${p}`;
		case "grep":
		case "find":
			return `${name} ${oneLine(String(args.pattern ?? ""), 40)}${p ? ` in ${p}` : ""}`;
		case "subagent":
			return `subagent ×${Array.isArray(args.tasks) ? args.tasks.length : 1}`;
		case "ask_parent":
			return `ask_parent: ${oneLine(String(args.question ?? ""), 60)}`;
		default:
			return `${name} ${oneLine(JSON.stringify(args), 50)}`;
	}
}

export class ChildAgent {
	status: ChildStatus = "pending";
	/** Text of the last assistant message that had any (the report). */
	private lastText = "";
	usage: UsageStats = emptyUsage();
	model?: string;
	stderr = "";
	error?: string;
	startedAt?: number;
	endedAt?: number;
	activity?: string;
	toolCalls = 0;
	sessionFile?: string;
	question?: ChildQuestion;
	notes: string[] = [];
	/** Generation speed of this child's model (tokens/s while streaming, time to first token). */
	readonly speed = new SpeedMeter();
	/** Unique across processes: counts tasks in the cost report. */
	readonly id = randomUUID().slice(0, 8);
	/** Spending per role and model (this task and its own subagents), drained into the parent session. */
	readonly ledger = new UsageLedger();
	readonly done: Promise<void>;

	private proc?: ChildProcess;
	private resolveDone!: () => void;
	private listeners = new Set<() => void>();
	private promptFile?: string;
	private settled = false;
	private stopReason?: string;
	/** The last reply ended in an error reported by the model or its provider. */
	modelError = false;
	private killTimers: ReturnType<typeof setTimeout>[] = [];
	private abortReason?: { status: ChildStatus; message: string };
	/** Task timeout: paused while the child waits for an answer to its question. */
	private taskTimer?: ReturnType<typeof setTimeout>;
	private taskLeftMs?: number;
	private taskArmedAt = 0;

	constructor(readonly opts: ChildOptions) {
		this.done = new Promise((resolve) => {
			this.resolveDone = resolve;
		});
	}

	onChange(fn: () => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	private changed() {
		for (const fn of this.listeners) {
			try {
				fn();
			} catch {
				/* listener errors must not kill the child */
			}
		}
	}

	get finished(): boolean {
		return this.status === "completed" || this.status === "failed" || this.status === "aborted";
	}

	finalText(): string {
		return this.lastText;
	}

	/** Start once a concurrency slot is free. */
	async start(signal?: AbortSignal): Promise<void> {
		await acquire();
		if (signal?.aborted || this.abortReason) {
			release();
			this.finish(this.abortReason?.status ?? "aborted", this.abortReason?.message ?? "aborted before start");
			return;
		}
		try {
			this.spawnChild();
		} catch (error) {
			release();
			this.finish("failed", `could not start pi: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private spawnChild() {
		const o = this.opts;
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-orchestra-"));
		this.promptFile = path.join(dir, "system.md");
		fs.writeFileSync(this.promptFile, o.systemPrompt, { encoding: "utf8", mode: 0o600 });

		const args = ["--mode", "rpc"];
		if (o.sessionDir) {
			fs.mkdirSync(o.sessionDir, { recursive: true });
			args.push("--session-dir", o.sessionDir);
		} else {
			args.push("--no-session");
		}
		args.push("--name", `${o.label}: ${oneLine(o.task, 60)}`);
		if (o.model) args.push("--model", o.model);
		if (o.thinking) args.push("--thinking", o.thinking);
		if (o.tools?.length) args.push("--tools", o.tools.join(","));
		args.push("--append-system-prompt", this.promptFile);
		args.push(o.approveProject ? "--approve" : "--no-approve");
		if (o.extraArgs?.length) args.push(...o.extraArgs);

		const env: NodeJS.ProcessEnv = { ...process.env };
		env[ENV.depth] = String(o.depth);
		env[ENV.mode] = o.mode;
		env[ENV.role] = o.role.name;
		env[ENV.path] = o.crumb;
		env[ENV.delegate] = o.delegate ? "1" : "0";
		if (o.owns) env[ENV.owns] = JSON.stringify(o.owns);
		else delete env[ENV.owns];
		if (o.runDir) env[ENV.runDir] = o.runDir;
		else delete env[ENV.runDir];
		if (o.autoAnswer) env[ENV.autoAnswer] = o.autoAnswer;
		else delete env[ENV.autoAnswer];

		const inv = piInvocation(args);
		const proc = spawn(inv.command, inv.args, { cwd: o.cwd, env, stdio: ["pipe", "pipe", "pipe"], shell: false });
		this.proc = proc;
		this.status = "running";
		this.startedAt = Date.now();
		this.activity = "starting";
		this.changed();

		const reader = lineReader((line) => this.handleLine(line));
		proc.stdout?.setEncoding("utf8");
		proc.stdout?.on("data", (chunk: string) => reader.push(chunk));
		proc.stderr?.setEncoding("utf8");
		proc.stderr?.on("data", (chunk: string) => {
			this.stderr = (this.stderr + chunk).slice(-8000);
		});
		proc.stdin?.on("error", () => {
			/* child exited while we were writing */
		});
		proc.on("error", (error) => this.finish("failed", `could not start pi: ${error.message}`));
		proc.on("close", (code, sig) => {
			reader.end();
			if (this.proc !== proc) return; // a fallback retry already replaced this process
			this.cleanup();
			if (this.abortReason) return this.finish(this.abortReason.status, this.abortReason.message);
			const exitNote = `exited before finishing (code ${code ?? "?"}${sig ? `, ${sig}` : ""})${this.stderr.trim() ? `: ${oneLine(this.stderr.trim(), 300)}` : ""}`;
			const failed = this.settled ? this.stopReason === "error" : true;
			if (failed && this.retryWithFallback(this.error ?? exitNote)) return;
			if (this.settled) this.finish(this.stopReason === "error" ? "failed" : this.stopReason === "aborted" ? "aborted" : "completed");
			// Keep the provider's message (e.g. "credits depleted") when the child dies after reporting it.
			else this.finish("failed", this.error ? `${this.error} (then ${exitNote})` : exitNote);
		});

		if (o.taskTimeoutMs > 0 && this.taskLeftMs === undefined) {
			this.taskLeftMs = o.taskTimeoutMs;
			this.armTaskTimer();
		}
		this.send({ id: "orchestra-prompt", type: "prompt", message: o.task });
	}

	private armTaskTimer() {
		if (this.taskTimer || this.taskLeftMs === undefined) return;
		this.taskArmedAt = Date.now();
		const minutes = Math.round(this.opts.taskTimeoutMs / 60000);
		this.taskTimer = setTimeout(() => this.abort(`timed out after ${minutes} min of work`, "failed"), Math.max(1000, this.taskLeftMs));
	}

	private pauseTaskTimer() {
		if (!this.taskTimer || this.taskLeftMs === undefined) return;
		clearTimeout(this.taskTimer);
		this.taskTimer = undefined;
		this.taskLeftMs -= Date.now() - this.taskArmedAt;
	}

	/**
	 * The model failed before doing any work, because of the provider (credits, auth, quota) or
	 * because it declined the request (pi reports a refusal as an error with the reason): start
	 * again with the next fallback model. True = retrying. Without a configured fallback the
	 * task fails with the reason and the user decides.
	 */
	private retryWithFallback(error: string): boolean {
		const next = this.opts.fallbackModels?.[0];
		if (!next || this.toolCalls > 0 || !(this.modelError || PROVIDER_ERROR.test(error))) return false;
		this.opts.fallbackModels = this.opts.fallbackModels!.slice(1);
		this.notes.push(`${this.opts.model ?? "the model"} failed (${oneLine(error, 140)}); retried with ${next}`);
		for (const t of this.killTimers) clearTimeout(t);
		this.killTimers = [];
		this.cleanup();
		this.opts.model = next;
		this.model = next;
		this.lastText = "";
		this.error = undefined;
		this.stderr = "";
		this.settled = false;
		this.stopReason = undefined;
		this.modelError = false;
		try {
			this.spawnChild(); // keeps the concurrency slot and the task timer
		} catch (e) {
			this.finish("failed", `could not start pi: ${e instanceof Error ? e.message : String(e)}`);
		}
		return true;
	}

	private send(record: unknown) {
		const stdin = this.proc?.stdin;
		if (!stdin || stdin.destroyed || !stdin.writable) return;
		stdin.write(`${JSON.stringify(record)}\n`);
	}

	private handleLine(line: string) {
		if (!line || !isUsedEvent(line)) return;
		let rec: any;
		try {
			rec = JSON.parse(line);
		} catch {
			return;
		}
		switch (rec.type) {
			case "response":
				if (rec.id === "orchestra-prompt" && rec.success === false) {
					this.error = `prompt rejected: ${rec.error ?? "unknown error"}`;
					this.stopReason = "error";
					this.settled = true;
					this.closeInput();
				} else if (rec.id === "orchestra-state") {
					this.sessionFile = rec.data?.sessionFile ?? undefined;
					this.closeInput();
				}
				break;
			case "message_end": {
				const msg = rec.message as Message | undefined;
				if (!msg) break;
				if (msg.role === "assistant") {
					this.resumeIfAnswered();
					const u = msg.usage;
					this.usage.turns++;
					this.spend(u, { provider: msg.provider, model: msg.responseModel ?? msg.model }, 1, countToolCalls(msg.content));
					this.usage.contextTokens = u?.totalTokens ?? this.usage.contextTokens;
					this.speed.end(u?.output ?? 0);
					this.model = msg.model ? `${msg.provider}/${msg.model}` : this.model;
					this.stopReason = msg.stopReason;
					this.modelError = msg.stopReason === "error";
					if (msg.errorMessage) this.error = msg.errorMessage;
					const text = msg.content
						.filter((part): part is { type: "text"; text: string } => part.type === "text")
						.map((part) => part.text)
						.join("\n")
						.trim();
					if (text) {
						this.lastText = text;
						this.activity = oneLine(text.split("\n").find((l) => l.trim()) ?? "", 90);
					}
				} else if (msg.role === "toolResult") {
					this.spend((msg as { usage?: Usage }).usage); // tools that call a model themselves
				}
				this.changed();
				break;
			}
			case "entry_appended": {
				// Usage outside the child's own messages: its subagents (recordUsage) and cache warming.
				const e = rec.entry;
				if (e?.type !== "usage") break;
				this.spend(e.usage, { provider: e.provider, model: e.model, ...(e.kind === SUBAGENT_KIND ? parseNote(e.note) : {}) });
				break;
			}
			case "compaction_end":
				this.spend(rec.result?.usage);
				break;
			case "turn_start":
				this.speed.request();
				break;
			case "message_update":
				if (isDelta(rec.assistantMessageEvent?.type)) this.speed.delta();
				break;
			case "tool_execution_start":
				this.resumeIfAnswered();
				this.toolCalls++;
				this.activity = describeToolCall(rec.toolName, rec.args ?? {});
				this.changed();
				break;
			case "agent_settled":
				this.settled = true;
				this.activity = "finishing";
				// Ask for the session file, then let the child shut down (closeInput runs on the response).
				this.send({ id: "orchestra-state", type: "get_state" });
				this.killTimers.push(setTimeout(() => this.closeInput(), 3000));
				this.changed();
				break;
			case "extension_ui_request":
				this.handleUiRequest(rec);
				break;
		}
	}

	/** Counts usage in this task's total and in the ledger (role, id and model default to this task's own). */
	private spend(u: Usage | undefined, by: Partial<LedgerRow> = {}, turns = by.turns ?? 0, tools = by.tools ?? 0) {
		if (!u) return;
		this.usage.input += u.input ?? 0;
		this.usage.output += u.output ?? 0;
		this.usage.cacheRead += u.cacheRead ?? 0;
		this.usage.cacheWrite += u.cacheWrite ?? 0;
		this.usage.cost += u.cost?.total ?? 0;
		const own = this.model ?? this.opts.model ?? "unknown/unknown";
		const slash = own.indexOf("/");
		this.ledger.add(
			{
				role: by.role ?? this.opts.role.name,
				task: by.task ?? this.id,
				// a call of this task: seen from here its parent is the child's main session ("-")
				parent: by.task ? (by.parent && by.parent !== "-" ? by.parent : this.id) : "-",
				label: by.label ?? this.opts.label,
				provider: by.provider ?? own.slice(0, slash),
				model: by.model ?? own.slice(slash + 1),
			},
			u,
			turns,
			tools,
		);
	}

	private handleUiRequest(rec: any) {
		const dialog = rec.method === "select" || rec.method === "confirm" || rec.method === "input" || rec.method === "editor";
		if (!dialog) return; // notify / status / widget: nothing to show
		if (rec.method === "input" && rec.title === ASK_MARKER) {
			let payload: Record<string, unknown> = {};
			try {
				payload = JSON.parse(rec.placeholder ?? "{}");
			} catch {
				payload = { question: String(rec.placeholder ?? "") };
			}
			this.question = {
				reqId: String(rec.id),
				question: String(payload.question ?? "(empty question)"),
				context: typeof payload.context === "string" ? payload.context : undefined,
				options: Array.isArray(payload.options) ? payload.options.map(String) : undefined,
				from: String(payload.from ?? this.opts.crumb),
				askedAt: Date.now(),
			};
			this.status = "waiting";
			this.activity = `waiting for answer: ${oneLine(this.question.question, 60)}`;
			this.pauseTaskTimer();
			this.changed();
			return;
		}
		// Nobody can see this dialog: cancel it so the child keeps going.
		this.notes.push(`auto-cancelled ${rec.method} dialog: ${oneLine(String(rec.title ?? ""), 80)}`);
		this.send({ type: "extension_ui_response", id: rec.id, cancelled: true });
	}

	/** Deliver an answer to the pending question (undefined = no answer). */
	answer(text: string | undefined): boolean {
		if (!this.question || this.finished) return false;
		const { reqId } = this.question;
		this.question = undefined;
		this.status = "running";
		this.activity = "continuing after answer";
		this.armTaskTimer();
		this.send(text === undefined ? { type: "extension_ui_response", id: reqId, cancelled: true } : { type: "extension_ui_response", id: reqId, value: text });
		this.changed();
		return true;
	}

	/** The child moved on without our answer (its own question timeout): count work time again. */
	private resumeIfAnswered() {
		if (this.status !== "waiting") return;
		this.question = undefined;
		this.status = "running";
		this.armTaskTimer();
	}

	abort(message = "aborted", status: ChildStatus = "aborted") {
		if (this.finished) return;
		this.abortReason = { status, message };
		if (!this.proc) {
			if (this.status === "pending") this.finish(status, message);
			return;
		}
		this.send({ type: "abort" });
		this.closeInput();
		this.killTimers.push(setTimeout(() => this.proc?.kill("SIGTERM"), 3000));
		this.killTimers.push(setTimeout(() => this.proc?.kill("SIGKILL"), 9000));
	}

	private closeInput() {
		const stdin = this.proc?.stdin;
		if (stdin && !stdin.destroyed) stdin.end();
	}

	private cleanup() {
		if (this.promptFile) {
			try {
				fs.rmSync(path.dirname(this.promptFile), { recursive: true, force: true });
			} catch {
				/* ignore */
			}
			this.promptFile = undefined;
		}
	}

	private finish(status: ChildStatus, error?: string) {
		if (this.finished) return;
		for (const t of this.killTimers) clearTimeout(t);
		this.killTimers = [];
		if (this.taskTimer) clearTimeout(this.taskTimer);
		this.taskTimer = undefined;
		const hadProcess = !!this.proc;
		this.status = status;
		if (error) this.error = error;
		this.endedAt = Date.now();
		this.activity = undefined;
		this.question = undefined;
		this.cleanup();
		if (hadProcess) release();
		this.changed();
		this.resolveDone();
	}
}
