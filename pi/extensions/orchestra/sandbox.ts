/**
 * Sandboxed shell for subagents (bubblewrap).
 *
 * edit/write outside a task's `owns` are blocked by parent.ts; this does the same for bash. It
 * protects against mistakes, not against a hostile program: files stay readable.
 *
 *   task with `owns`, or a role   the project is an overlay: owned paths are real, every other
 *   that cannot edit              change goes to a private scratch layer that is dropped at the
 *                                 end. Builds and tests therefore work and stay incremental, and
 *                                 parallel tasks do not see each other's build output.
 *   writer without `owns`         the project is writable, the rest of the disk is read-only
 *
 * /tmp and tool caches (~/.cache, ~/.cargo, ...) are always writable. The network is off except
 * for the roles in orchestra.json "sandbox.network". Without a working bwrap nothing changes.
 * PI_SANDBOX=0 turns it off.
 */
import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createBashToolDefinition, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { loadConfig } from "./config.ts";
import { holdoutLock, type Lock } from "./holdout.ts";
import { matchesAny, normalizePattern, relativeInside, staticPrefix } from "./ownership.ts";
import { readIdentity } from "./shared.ts";

/** Tool caches under $HOME that builds write to. */
const CACHES = [".cache", ".cargo", ".npm", ".ccache", ".gradle", ".m2", "go", ".local/share/uv", ".local/share/pnpm"];
const scratchRoot = () => path.join(os.homedir(), ".cache", "pi-sandbox");

export interface SandboxOptions {
	cwd: string;
	/** Paths the task may change, relative to cwd. Undefined = the whole project. */
	owns?: string[];
	network: boolean;
	/** Extra writable directories (absolute, or starting with ~/). */
	writable: string[];
	/** Asked before every command: locked holdout data (holdout.ts). */
	lock?: () => Lock;
	/** Never treated as ignorable build output, although often gitignored. */
	artifactsDir: string;
}

const git = (cwd: string, args: string[], input?: string) => {
	const r = spawnSync("git", args, { cwd, input, encoding: "utf8", maxBuffer: 64 << 20 });
	return r.status === 0 ? r.stdout : undefined;
};
const isDir = (p: string) => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;
const isWhiteout = (st: fs.Stats) => st.isCharacterDevice() && st.rdev === 0; // overlayfs' mark for "deleted"
const quote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
const remove = (p: string) => fs.rmSync(p, { recursive: true, force: true });

export class Sandbox {
	readonly project: string;
	/** Private layer for changes outside the owned paths; undefined when the whole project is writable. */
	readonly scratch?: string;
	private readonly args: string[];
	private readonly reported = new Set<string>();

	constructor(private readonly o: SandboxOptions) {
		const cwd = fs.realpathSync(o.cwd);
		this.project = fs.realpathSync(git(cwd, ["rev-parse", "--show-toplevel"])?.trim() || cwd);
		const home = os.homedir();
		const args = ["--die-with-parent", "--ro-bind", "/", "/", "--dev-bind", "/dev", "/dev"];
		const bind = (p: string) => {
			if (fs.existsSync(p)) args.push("--bind", fs.realpathSync(p), fs.realpathSync(p));
		};
		for (const p of ["/tmp", "/var/tmp", os.tmpdir(), ...CACHES.map((c) => path.join(home, c))]) bind(p);

		const everything = !o.owns || o.owns.some((p) => [".", "**", "**/*"].includes(normalizePattern(p)) && cwd === this.project);
		if (everything) {
			args.push("--dev-bind", "/proc", "/proc");
			bind(this.project);
			const common = git(cwd, ["rev-parse", "--git-common-dir"])?.trim(); // elsewhere in a linked worktree
			if (common) bind(path.resolve(cwd, common));
		} else {
			fs.mkdirSync(scratchRoot(), { recursive: true });
			this.scratch = fs.mkdtempSync(path.join(scratchRoot(), "s-"));
			for (const d of ["upper", "work"]) fs.mkdirSync(path.join(this.scratch, d));
			// A process left in the background would keep the scratch layer mounted: end them with the command.
			args.push("--unshare-pid", "--proc", "/proc");
			args.push("--overlay-src", this.project, "--overlay", path.join(this.scratch, "upper"), path.join(this.scratch, "work"), this.project);
			for (const dir of this.ownedDirs(cwd)) bind(dir);
		}
		for (const p of o.writable) bind(p.replace(/^~(?=\/|$)/, home));
		args.push("--chdir", cwd);
		this.args = args;
	}

	/**
	 * Owned directories, mounted for real. Single files and globs like src/*.ts are not: a
	 * mounted file cannot be replaced (sed -i). They are copied back after each command (settle).
	 */
	private ownedDirs(cwd: string): string[] {
		const dirs: string[] = [];
		for (const raw of this.o.owns ?? []) {
			const p = normalizePattern(raw);
			const tree = p.match(/^([^*?[{]+)\/(\*\*(\/\*)?)?$/)?.[1];
			const dir = path.resolve(cwd, tree ?? p);
			if (relativeInside(this.project, dir) === undefined) continue;
			if (tree) fs.mkdirSync(dir, { recursive: true });
			if (tree || isDir(dir)) dirs.push(dir);
		}
		return dirs;
	}

	/** Undefined when it works here, otherwise why not. */
	problem(): string | undefined {
		const r = spawnSync("bwrap", [...this.args, "--", "true"], { encoding: "utf8", timeout: 5000 });
		return r.status === 0 ? undefined : (r.error?.message ?? r.stderr.trim()) || `bwrap exited with ${r.status}`;
	}

	lock(): Lock {
		return this.o.lock?.() ?? { hidden: [], offline: false };
	}

	wrap(command: string, shell = "bash"): string {
		const { hidden, offline } = this.lock();
		const extra = hidden.flatMap((dir) => ["--tmpfs", dir, "--remount-ro", dir]); // an empty folder
		if (offline || !this.o.network) extra.push("--unshare-net");
		return `exec bwrap ${[...this.args, ...extra, "--", shell, "-c", command].map(quote).join(" ")}`;
	}

	/**
	 * After a command: files the task owns move from the scratch layer into the project; changes
	 * to other existing files are undone, so that bash and the read tool agree. New files and
	 * ignored build output stay in the scratch layer. Returns what the agent must know.
	 */
	settle(): string[] {
		if (!this.scratch) return [];
		const cwd = fs.realpathSync(this.o.cwd);
		const upper = path.join(this.scratch, "upper");
		const owns = (this.o.owns ?? []).map(normalizePattern);
		const own = (rel: string) => {
			const r = relativeInside(cwd, path.join(this.project, rel));
			return r !== undefined && r !== "." && matchesAny(r, owns);
		};
		const mayContainOwned = (rel: string) => {
			const dir = path.join(this.project, rel);
			return owns.some((p) => {
				const prefix = path.resolve(cwd, staticPrefix(p));
				return prefix.startsWith(`${dir}/`) || (/[*?[{]/.test(p) && `${dir}/`.startsWith(`${prefix}/`));
			});
		};
		const undone: string[] = [];
		const kept: string[] = [];
		let level = [""];
		while (level.length) {
			const entries = level.flatMap((d) => fs.readdirSync(path.join(upper, d)).map((n) => (d ? `${d}/${n}` : n))).filter((rel) => rel !== ".git");
			const mine = new Set(entries.filter(own));
			// a pattern like target/ matches a directory the project does not have only with the slash
			const ignored = this.ignored(entries.filter((rel) => !mine.has(rel)).map((rel) => (isDir(path.join(upper, rel)) ? `${rel}/` : rel)));
			level = [];
			for (const rel of entries) {
				const from = path.join(upper, rel);
				const real = path.join(this.project, rel);
				const st = fs.lstatSync(from);
				const current = fs.lstatSync(real, { throwIfNoEntry: false });
				if (st.isDirectory()) {
					if (ignored.has(rel) && !mayContainOwned(rel)) continue;
					if (mine.has(rel) || current?.isDirectory() || mayContainOwned(rel)) {
						if (mine.has(rel)) fs.mkdirSync(real, { recursive: true });
						level.push(rel);
					} else kept.push(`${rel}/`);
				} else if (mine.has(rel)) {
					if (isWhiteout(st)) remove(real);
					else {
						fs.mkdirSync(path.dirname(real), { recursive: true });
						if (current?.isDirectory()) remove(real);
						const tmp = `${real}.pi-${process.pid}`;
						fs.cpSync(from, tmp, { verbatimSymlinks: true, preserveTimestamps: true });
						fs.renameSync(tmp, real);
					}
					remove(from);
				} else if (ignored.has(rel)) {
					// build output
				} else if (current) {
					const same = st.isFile() && current.isFile() && st.size === current.size && st.size < 32 << 20 && fs.readFileSync(from).equals(fs.readFileSync(real));
					remove(from);
					if (!same) undone.push(isWhiteout(st) ? `${rel} (deleted)` : rel);
				} else if (isWhiteout(st)) remove(from);
				else kept.push(rel);
			}
		}
		// The index is only a cache here; a stale copy would hide later changes of the project.
		remove(path.join(upper, ".git", "index"));
		const notes: string[] = [];
		const list = (files: string[]) => `${files.slice(0, 10).join(", ")}${files.length > 10 ? ` and ${files.length - 10} more` : ""}`;
		if (undone.length) notes.push(`Undone, because these files are outside the paths you own: ${list(undone)}. If your task needs the change, say so in your report or ask_parent.`);
		const fresh = kept.filter((f) => !this.reported.has(f));
		for (const f of fresh) this.reported.add(f);
		if (fresh.length) notes.push(`Only in your sandbox, dropped when you finish (outside the paths you own): ${list(fresh)}. The read tool cannot see them; use bash or /tmp.`);
		if (!this.reported.has(".git") && fs.existsSync(path.join(upper, ".git", "logs", "HEAD"))) {
			this.reported.add(".git");
			notes.push("The commit, reset or checkout happened only in your sandbox; the project's git history is unchanged.");
		}
		return notes;
	}

	private ignored(rels: string[]): Set<string> {
		if (!rels.length) return new Set();
		const art = normalizePattern(this.o.artifactsDir).replace(/\/$/, "");
		const out = git(this.project, ["check-ignore", "--stdin", "-z"], rels.join("\0")) ?? "";
		return new Set(out.split("\0").map((rel) => rel.replace(/\/$/, "")).filter((rel) => rel && rel !== art && !rel.startsWith(`${art}/`)));
	}

	dispose() {
		if (!this.scratch) return;
		// overlayfs leaves a directory without permissions; big build trees should not delay the exit
		spawn("sh", ["-c", 'chmod -R u+rwx "$1"; rm -rf -- "$1"', "sh", this.scratch], { detached: true, stdio: "ignore" }).unref();
	}

	/** For the tool description. */
	describe(): string {
		const where = this.scratch
			? `You can change ${this.o.owns?.length ? this.o.owns.join(", ") : "no project files"}; other changes in the project are private to you and dropped when you finish, so builds and tests work normally.`
			: "You can change the project; the rest of the disk is read-only.";
		return `Runs in a sandbox. ${where} /tmp and tool caches are writable.${this.scratch ? " Processes left in the background end with the command." : ""} Network: ${!this.o.network ? "off (localhost only inside one command)" : this.lock().offline ? "off until release_holdout" : "on"}.`;
	}
}

/** Hints for failures the sandbox causes, so the agent does not hunt for another reason. */
export function hints(output: string, network: boolean, lock?: Lock): string[] {
	const out: string[] = [];
	if (lock?.hidden.length && /holdout/i.test(output)) out.push("data/holdout/ is locked and looks empty to you. An experimenter opens it with release_holdout after choosing its variant on validation.");
	if (/read-only file system/i.test(output)) out.push("The sandbox made that path read-only for you. If the task needs it, say so in your report or ask_parent.");
	if ((!network || lock?.offline) && /could not resolve|name resolution|network is unreachable|ENOTFOUND|EAI_AGAIN|failed to connect|could not connect/i.test(output)) out.push(`The network is off ${network ? "until the holdout is released" : "for your role"}. If the task needs a download, say so in your report or ask_parent.`);
	return out;
}

/** Scratch layers of children that were killed. */
function sweep() {
	try {
		for (const d of fs.readdirSync(scratchRoot())) {
			const dir = path.join(scratchRoot(), d);
			if (Date.now() - fs.statSync(dir).mtimeMs > 24 * 3600_000) spawn("sh", ["-c", 'chmod -R u+rwx "$1"; rm -rf -- "$1"', "sh", dir], { detached: true, stdio: "ignore" }).unref();
		}
	} catch {
		/* nothing to clean */
	}
}

/** Child side: replaces this subagent's bash tool. */
export function registerSandbox(pi: ExtensionAPI): () => boolean {
	const identity = readIdentity();
	if (identity.depth === 0 || process.env.PI_SANDBOX === "0") return () => false;
	let sandbox: Sandbox | undefined;

	pi.on("session_start", async (_event, ctx) => {
		sandbox?.dispose();
		sandbox = undefined;
		const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
		const tools = pi.getActiveTools();
		if (!config.sandbox.enabled || !tools.includes("bash")) return;
		const canEdit = tools.includes("edit") || tools.includes("write");
		const network = config.sandbox.network.includes(identity.role ?? "");
		try {
			sweep();
			sandbox = new Sandbox({ cwd: ctx.cwd, owns: identity.owns ?? (canEdit ? undefined : []), network, lock: () => holdoutLock(ctx.cwd, config.artifactsDir, identity), writable: config.sandbox.writable, artifactsDir: config.artifactsDir });
			const problem = sandbox.problem();
			if (problem) throw new Error(problem);
		} catch (error) {
			sandbox?.dispose();
			sandbox = undefined;
			console.error(`sandbox off: ${error instanceof Error ? error.message : error}`);
			return;
		}
		const box = sandbox;
		const { shellPath, shellCommandPrefix } = pi.getSettings();
		const bash = createBashToolDefinition(ctx.cwd, {
			shellPath,
			commandPrefix: shellCommandPrefix,
			spawnHook: (c) => ({ ...c, command: box.wrap(c.command, shellPath) }),
		});
		// The scratch layer can be mounted only once at a time: parallel calls take turns.
		let turn: Promise<unknown> = Promise.resolve();
		pi.registerTool({
			...bash,
			description: `${bash.description} ${box.describe()}`,
			execute(id, params, signal, onUpdate, toolCtx) {
				const run = async () => {
					const extra = (output: string) => [...box.settle(), ...hints(output, network, box.lock())].map((n) => `[sandbox] ${n}`).join("\n");
					try {
						const result = await bash.execute(id, params, signal, onUpdate, toolCtx);
						const note = extra(result.content.map((c) => (c.type === "text" ? c.text : "")).join("\n"));
						return note ? { ...result, content: [...result.content, { type: "text" as const, text: note }] } : result;
					} catch (error) {
						// timeouts and aborts are thrown with the output as the message
						const message = error instanceof Error ? error.message : String(error);
						const note = extra(message);
						throw note ? new Error(`${message}\n\n${note}`) : error;
					}
				};
				const mine = box.scratch ? turn.then(run, run) : run();
				turn = mine.catch(() => {});
				return mine;
			},
		});
	});
	pi.on("session_shutdown", async () => {
		sandbox?.dispose();
		sandbox = undefined;
	});
	return () => sandbox !== undefined;
}

/** For /orchestra show. */
export function sandboxStatus(cwd: string, config: { sandbox: { enabled: boolean; network: string[] } }): string {
	if (!config.sandbox.enabled || process.env.PI_SANDBOX === "0") return "off";
	try {
		const box = new Sandbox({ cwd, owns: [], network: false, writable: [], artifactsDir: "thoughts" });
		const problem = box.problem();
		box.dispose();
		return problem ? `not working here, subagents run without it (${problem.split("\n")[0]})` : `on; network only for ${config.sandbox.network.join(", ") || "nobody"}`;
	} catch (e) {
		return `not working here, subagents run without it (${e instanceof Error ? e.message : e})`;
	}
}
