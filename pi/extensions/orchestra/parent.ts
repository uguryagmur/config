/**
 * Child-side pieces: the `ask_parent` tool and the file-ownership guard.
 *
 * ask_parent climbs the agent tree one level at a time:
 *   subagent  -> its parent agent (who answers, or escalates with its own ask_parent)
 *   top level -> the user (human mode) / "decide yourself" (fully-automated mode)
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { loadConfig } from "./config.ts";
import { matchesAny, relativeInside } from "./ownership.ts";
import { ASK_MARKER, oneLine, readIdentity } from "./shared.ts";
import type { Host } from "./subagent.ts";

const OTHER = "✎ Type a different answer…";

export function registerChildSide(pi: ExtensionAPI, host: Host) {
	const identity = readIdentity();

	// ── ownership guard ──────────────────────────────────────────────────────
	if (identity.owns !== undefined) {
		const owns = identity.owns;
		pi.on("tool_call", async (event, ctx) => {
			if (event.toolName !== "edit" && event.toolName !== "write") return;
			const input = event.input as { path?: unknown; file_path?: unknown };
			const target = typeof input.path === "string" ? input.path : typeof input.file_path === "string" ? input.file_path : undefined;
			if (!target) return;
			const rel = relativeInside(ctx.cwd, target.replace(/^@/, ""));
			if (rel && owns.length && matchesAny(rel, owns)) return;
			return {
				block: true,
				reason: owns.length
					? `"${target}" is outside the paths you own (${owns.join(", ")}). Other agents may be editing it in parallel. Do not change it (not through bash either); mention the needed change in your report, or use ask_parent if it blocks you.`
					: "You are read-only in this run: do not modify files. Put your findings in your final report.",
			};
		});
	}

	// ── ask_parent ───────────────────────────────────────────────────────────
	pi.registerTool({
		name: "ask_parent",
		label: "Ask parent",
		description:
			"Ask the agent that started you (or, at the top level, the user) a blocking question and wait for the answer. Use only for decisions you cannot settle from the code, the task or the documents you were given.",
		promptSnippet: "Ask your parent agent (or the user) a blocking question",
		promptGuidelines: [
			"Use ask_parent for a decision that changes the outcome and that the code, task and documents do not settle; include what you found and the options with your recommendation. Look up or decide everything else yourself.",
		],
		parameters: Type.Object({
			question: Type.String({ description: "One precise question" }),
			context: Type.Optional(Type.String({ description: "What you found / why it matters (short)" })),
			options: Type.Optional(Type.Array(Type.String(), { description: "Concrete options, recommended one first" })),
		}),
		renderCall(args, theme) {
			return new Text(theme.fg("toolTitle", theme.bold("ask_parent ")) + theme.fg("warning", oneLine(args.question ?? "", 100)), 0, 0);
		},
		async execute(_id, params, signal, _onUpdate, ctx) {
			const reply = (text: string, details: Record<string, unknown> = {}) => ({
				content: [{ type: "text" as const, text }],
				details: { question: params.question, ...details },
			});

			// Unattended loops (ralph): there is nobody to ask.
			if (identity.autoAnswer) return reply(identity.autoAnswer, { answeredBy: "auto" });

			const config = loadConfig(ctx.cwd, ctx.isProjectTrusted());
			const mode = host.mode(ctx);

			// Subagent: the question goes to the parent process over RPC.
			if (identity.depth > 0 && ctx.mode === "rpc") {
				const minutes = config.questionTimeoutMinutes[mode];
				const payload = JSON.stringify({ question: params.question, context: params.context, options: params.options, from: identity.path });
				const answer = await ctx.ui.input(ASK_MARKER, payload, { timeout: minutes * 60_000, signal });
				if (answer === undefined || !answer.trim()) {
					return reply(
						`No answer from your parent within ${minutes} min. Proceed with the most conservative, reversible option and list it under "Assumptions" in your final report.`,
						{ answeredBy: "timeout" },
					);
				}
				return reply(`Answer from your parent: ${answer}`, { answer, answeredBy: "parent" });
			}

			// Top level, human in the loop.
			if (mode === "human" && ctx.hasUI) {
				const title = [`Agent question (${identity.path}):`, params.question, params.context ? `\nContext: ${params.context}` : ""]
					.filter(Boolean)
					.join("\n");
				let answer: string | undefined;
				if (params.options?.length) {
					const choice = await ctx.ui.select(title, [...params.options, OTHER], { signal });
					answer = choice === OTHER ? await ctx.ui.input("Your answer:", "", { signal }) : choice;
				} else {
					answer = await ctx.ui.editor(title, "");
				}
				if (answer === undefined || !answer.trim()) {
					return reply("The user dismissed the question without answering. Decide yourself (prefer the reversible option) and say what you chose.", {
						answeredBy: "dismissed",
					});
				}
				return reply(`Answer from the user: ${answer}`, { answer, answeredBy: "user" });
			}

			// Top level, nobody watching.
			return reply(
				"No human is available (fully-automated mode). You are the final decision maker: choose the option that is most consistent with the task and plan and easiest to reverse, record the decision and its reasoning (rpi_record if a flow is active), and continue.",
				{ answeredBy: "self" },
			);
		},
	});
}
