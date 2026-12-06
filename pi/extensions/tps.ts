/**
 * tps - generation speed in the footer: tokens per second of the last reply, time to first
 * token, and the average of the current model in this session.
 *
 *   42 tok/s · first token 1.3s · claude-sonnet-5-5 avg 38 tok/s
 *
 * /tps shows the averages of every model used in this session. Subagent speeds are in their
 * batch results and in /agents (orchestra extension). PI_TPS=0 turns the footer item off.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { fmtSeconds, fmtTps, isDelta, SpeedMeter } from "./orchestra/speed.ts";

export default function tps(pi: ExtensionAPI) {
	if (process.env.PI_TPS === "0") return;
	let meters = new Map<string, SpeedMeter>();
	let current: SpeedMeter | undefined;
	const meterFor = (model: string) => {
		let m = meters.get(model);
		if (!m) meters.set(model, (m = new SpeedMeter()));
		return m;
	};
	const modelOf = (ctx: ExtensionContext) => (ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "model");

	pi.on("session_start", async (_event, ctx) => {
		meters = new Map();
		current = undefined;
		if (ctx.hasUI) ctx.ui.setStatus("tps", undefined);
	});

	pi.on("turn_start", async (_event, ctx) => {
		current = meterFor(modelOf(ctx));
		current.request();
	});

	pi.on("message_update", async (event) => {
		if (isDelta((event as { assistantMessageEvent?: { type?: string } }).assistantMessageEvent?.type)) current?.delta();
	});

	pi.on("message_end", async (event, ctx) => {
		const msg = event.message as { role: string; model?: string; usage?: { output?: number } };
		if (msg.role !== "assistant" || !current) return;
		const sample = current.end(msg.usage?.output ?? 0);
		if (!sample || !ctx.hasUI) return;
		const name = msg.model ?? modelOf(ctx).replace(/^[^/]+\//, "");
		ctx.ui.setStatus(
			"tps",
			`${fmtTps(sample.tps)} tok/s${sample.ttftMs !== undefined ? ` · first token ${fmtSeconds(sample.ttftMs)}` : ""} · ${name} avg ${fmtTps(current.average)}`,
		);
	});

	pi.registerCommand("tps", {
		description: "Generation speed (tokens/s) and time to first token per model in this session",
		async handler(_args, ctx) {
			const rows = [...meters.entries()].filter(([, m]) => m.average !== undefined);
			if (!rows.length) return ctx.ui.notify("No reply measured yet in this session (replies under 16 tokens or 0.1 s are skipped).", "info");
			ctx.ui.notify(
				[
					"Model · avg tok/s · avg first token · output tokens measured",
					...rows.map(([model, m]) => `${model} · ${fmtTps(m.average)} · ${fmtSeconds(m.averageTtftMs)} · ${m.output}`),
					"Subagents: their speed is in each batch result and in /agents.",
				].join("\n"),
				"info",
			);
		},
	});
}
