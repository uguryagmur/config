/**
 * /orchestra - pick the model and thinking level for the orchestrator and for
 * every subagent role, saved in orchestra.json (user, or project with `project`).
 */
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import { discoverAgents } from "./agents.ts";
import { loadConfig, type ModelChoice, projectConfigPath, setChoice, updateConfigFile, userConfigPath } from "./config.ts";
import { sandboxStatus } from "./sandbox.ts";
import { THINKING_LEVELS } from "./shared.ts";

const INHERIT = "(inherit)";
/** Ralph iterations always run on the model and thinking level of the current session (ralph.ts). */
const FOLLOWS_SESSION = "ralph";

function fmt(choice: ModelChoice | undefined, fallback = "inherit"): string {
	if (!choice?.model && !choice?.thinking) return fallback;
	return `${choice.model ?? "inherit"} · ${choice.thinking ?? "inherit"}`;
}

async function pickChoice(ctx: ExtensionCommandContext, title: string, current: ModelChoice | undefined): Promise<ModelChoice | undefined> {
	const available = ctx.modelRegistry.getAvailable();
	const models = available.map((m) => `${m.provider}/${m.id}`).sort();
	const model = await ctx.ui.select(`${title}: model (now ${current?.model ?? "inherit"})`, [INHERIT, ...models]);
	if (model === undefined) return undefined;
	// Only offer levels the chosen model supports (pi would round others up anyway).
	const picked = available.find((m) => `${m.provider}/${m.id}` === model);
	const levels = picked ? (getSupportedThinkingLevels(picked) as string[]) : THINKING_LEVELS;
	const thinking = await ctx.ui.select(`${title}: thinking level (now ${current?.thinking ?? "inherit"})`, [INHERIT, ...levels]);
	if (thinking === undefined) return undefined;
	return {
		model: model === INHERIT ? undefined : model,
		thinking: thinking === INHERIT ? undefined : (thinking as ModelChoice["thinking"]),
	};
}

export function registerCommands(pi: ExtensionAPI) {
	pi.registerCommand("orchestra", {
		description: "Models & thinking per agent role (orchestra.json). /orchestra [project|show]",
		getArgumentCompletions(prefix) {
			const items = ["project", "show"].filter((s) => s.startsWith(prefix.trim())).map((s) => ({ value: s, label: s }));
			return items.length ? items : null;
		},
		async handler(args, ctx) {
			const arg = args.trim();
			const trusted = ctx.isProjectTrusted();
			if (arg === "show") {
				const config = loadConfig(ctx.cwd, trusted);
				const agents = discoverAgents(ctx.cwd, trusted);
				const lines = [
					`orchestrator: ${fmt(config.orchestrator, "session model")}`,
					`defaults: ${fmt(config.defaults)}`,
					...[...agents.values()].map((a) =>
						a.name === FOLLOWS_SESSION ? `${a.name}: the current session model (/model)` : `${a.name}: ${fmt(config.roles[a.name], a.model ? `${a.model} (agent file)` : "inherit")}`,
					),
					`mode for new flows: ${config.defaultMode} · concurrency ${config.maxConcurrency} · depth ${config.maxDepth} · artifacts ${config.artifactsDir}/`,
					`sandboxed shell for subagents: ${sandboxStatus(ctx.cwd, config)}`,
				];
				ctx.ui.notify(lines.join("\n"), "info");
				return;
			}
			if (arg === "project" && !trusted) {
				ctx.ui.notify("This project is not trusted; project settings (.pi/orchestra.json) are ignored. Use /trust first.", "warning");
				return;
			}
			const scope = arg === "project" ? "project" : "user";
			const file = scope === "project" ? projectConfigPath(ctx.cwd) : userConfigPath();
			if (!ctx.hasUI) return;

			while (true) {
				const config = loadConfig(ctx.cwd, trusted);
				const agents = [...discoverAgents(ctx.cwd, trusted).values()];
				const rows: { label: string; run: () => Promise<void> }[] = [
					{
						label: `Orchestrator (main session during /rpi): ${fmt(config.orchestrator, "session model")}`,
						run: async () => {
							const c = await pickChoice(ctx, "Orchestrator", config.orchestrator);
							if (c) setChoice(file, "orchestrator", c);
						},
					},
					{
						label: `Default for every subagent: ${fmt(config.defaults)}`,
						run: async () => {
							const c = await pickChoice(ctx, "Subagent default", config.defaults);
							if (c) setChoice(file, "defaults", c);
						},
					},
					...agents.map((a) => ({
						label: a.name === FOLLOWS_SESSION ? `${a.name}: the current session model (/model)` : `${a.name}: ${fmt(config.roles[a.name], a.model ? `${a.model} (agent file)` : "inherit")}`,
						run: async () => {
							if (a.name === FOLLOWS_SESSION) {
								ctx.ui.notify("Ralph iterations run on the current session model and thinking level. Pick them with /model before starting the loop, or tell the agent which model to use.", "info");
								return;
							}
							const c = await pickChoice(ctx, a.name, config.roles[a.name]);
							if (c) setChoice(file, { role: a.name }, c);
						},
					})),
					{
						label: `Mode for new /rpi flows: ${config.defaultMode}`,
						run: async () => {
							const m = await ctx.ui.select("Default mode for /rpi", ["human", "auto"]);
							if (m) updateConfigFile(file, (raw) => (raw.defaultMode = m));
						},
					},
					{ label: "Done", run: async () => {} },
				];
				const pick = await ctx.ui.select(`orchestra.json (${scope}: ${file}) - choose what to change`, rows.map((r) => r.label));
				if (!pick || pick === "Done") break;
				await rows.find((r) => r.label === pick)?.run();
			}
			ctx.ui.notify(`Saved to ${file}. New subagents use it right away.`, "info");
		},
	});
}
