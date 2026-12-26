/**
 * Agent role definitions: markdown files with frontmatter.
 *
 *   ---
 *   name: rpi-researcher
 *   description: What the role is for (shown to the orchestrating model)
 *   tools: read, grep, find, ls, bash, write    # allowlist; omit = pi defaults
 *   model: anthropic/claude-sonnet-5-6           # optional default
 *   thinking: medium                             # optional default
 *   delegate: false                              # may this role spawn its own subagents?
 *   ---
 *   System prompt for the role…
 *
 * Search order (later overrides earlier by name):
 *   <config package>/agents  <  ~/.pi/agent/agents  <  <project>/.pi/agents (trusted projects only)
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { CONFIG_DIR_NAME, getAgentDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { isThinkingLevel, packageRoot, withSkillPaths } from "./shared.ts";

export interface AgentDef {
	name: string;
	description: string;
	tools?: string[];
	model?: string;
	thinking?: ThinkingLevel;
	delegate: boolean;
	prompt: string;
}

type Frontmatter = {
	name?: unknown;
	description?: unknown;
	tools?: unknown;
	model?: unknown;
	thinking?: unknown;
	delegate?: unknown;
};

function toolList(value: unknown): string[] | undefined {
	const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
	const tools = raw.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean);
	return tools.length ? tools : undefined;
}

function loadDir(dir: string): AgentDef[] {
	let entries: fs.Dirent[];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return [];
	}
	const out: AgentDef[] = [];
	for (const entry of entries) {
		if (!entry.name.endsWith(".md") || entry.name.startsWith("_")) continue;
		const file = path.join(dir, entry.name);
		try {
			const { frontmatter, body } = parseFrontmatter<Frontmatter>(fs.readFileSync(file, "utf8"));
			if (typeof frontmatter.name !== "string" || typeof frontmatter.description !== "string") continue;
			out.push({
				name: frontmatter.name.trim(),
				description: frontmatter.description.trim(),
				tools: toolList(frontmatter.tools),
				model: typeof frontmatter.model === "string" && frontmatter.model.trim() ? frontmatter.model.trim() : undefined,
				thinking: isThinkingLevel(frontmatter.thinking) ? frontmatter.thinking : undefined,
				delegate: frontmatter.delegate === true || frontmatter.delegate === "true",
				prompt: withSkillPaths(body.trim()),
			});
		} catch {
			/* a broken file must not hide the other agents */
		}
	}
	return out;
}

export const packageAgentsDir = () => path.join(packageRoot(), "agents");
export const userAgentsDir = () => path.join(getAgentDir(), "agents");
export const projectAgentsDir = (cwd: string) => path.join(cwd, CONFIG_DIR_NAME, "agents");

export function discoverAgents(cwd: string, projectTrusted: boolean): Map<string, AgentDef> {
	const map = new Map<string, AgentDef>();
	const add = (defs: AgentDef[]) => {
		for (const def of defs) map.set(def.name, def);
	};
	add(loadDir(packageAgentsDir(), "package"));
	add(loadDir(userAgentsDir(), "user"));
	if (projectTrusted) add(loadDir(projectAgentsDir(cwd), "project"));
	return map;
}

/**
 * True when the role has file-editing tools (edit/write, or pi's default tool set).
 * Bash-only roles (scouts, reviewers) are treated as read-only; stray writes through
 * bash are caught by the git check after a parallel batch.
 */
export function canWrite(def: AgentDef): boolean {
	if (!def.tools) return true;
	return def.tools.some((t) => t === "edit" || t === "write");
}

/** True when no task of this `subagent` call may change a file: a bash-only role, or `owns: []`. */
export function onlyReads(input: unknown, agents: Map<string, AgentDef>): boolean {
	const tasks = (input as { tasks?: { agent?: string; owns?: string[] }[] })?.tasks;
	if (!tasks?.length) return false;
	return tasks.every((t) => {
		const def = agents.get(t.agent ?? "");
		return t.owns?.length === 0 || (!!def && !canWrite(def));
	});
}
