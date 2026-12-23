/**
 * slow-commands: after a shell command of more than 15 seconds, remind Claude Opus 5.6 to keep
 * slow commands short (run independent parts at the same time, same checks as before).
 *
 * The text and the limits (15 s, at most once per minute, only Opus 5.6) are Anthropic's advice
 * for this model:
 * https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
 * The reminder goes to the model before its next step and is not shown. PI_SLOW_REMINDER=0 turns it off.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const SLOW_MS = 15_000;
const PAUSE_MS = 60_000;
const REMINDER =
	"One of your commands was slow. From now on, make slow commands finish sooner. Still run every test and check you normally would, just as often, including the slow ones. Split slow commands, such as test suites, into parts that don't depend on each other and run them at the same time in one tool call. When you write a script to check or measure something, make it finish in about a minute, unless you need a longer run to get a reliable answer. Don't save time in a way that could overload the computer, damage the user's project, or make the results less reliable. Before deleting something you didn't create, look at what it contains, and ask first if it holds anything the user didn't mention. Still ask for authorization when you normally would, and keep working if the user asked you to.";

export default function slowCommands(pi: ExtensionAPI) {
	if (process.env.PI_SLOW_REMINDER === "0") return;
	let last = Number.NEGATIVE_INFINITY;
	pi.on("tool_execution_end", async (event, ctx) => {
		if (event.toolName !== "bash" || (event.durationMs ?? 0) <= SLOW_MS) return;
		if (!ctx.model?.id.includes("claude-opus-5-6") || ctx.signal?.aborted) return;
		const now = Date.now();
		if (now - last < PAUSE_MS) return;
		last = now;
		pi.sendMessage({ customType: "slow-command", content: REMINDER, display: false }, { deliverAs: "steer" });
	});
}
