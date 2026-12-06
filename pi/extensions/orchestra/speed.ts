/**
 * Generation speed of a model: output tokens per second while it streams.
 *
 * Measured from the first streamed token (text, thinking or tool-call delta) to the end of
 * the message, so the wait before the first token (queueing, prompt processing) is not
 * mixed in; that wait is reported separately as time to first token (TTFT). Output tokens
 * include thinking tokens. Used by the tps extension (main session) and runner.ts (subagents).
 */
export interface SpeedSample {
	tps: number;
	ttftMs?: number;
	output: number;
}

export class SpeedMeter {
	private requestAt?: number;
	private firstAt?: number;
	output = 0;
	genMs = 0;
	ttftMs = 0;
	ttftCount = 0;
	last?: SpeedSample;

	/** A model request starts (turn_start). */
	request(now = Date.now()) {
		this.requestAt = now;
		this.firstAt = undefined;
	}

	/** A streamed delta arrived. */
	delta(now = Date.now()) {
		this.firstAt ??= now;
	}

	/** The assistant message ended with this many output tokens. Short replies are not measured. */
	end(outputTokens: number, now = Date.now()): SpeedSample | undefined {
		const first = this.firstAt;
		const requested = this.requestAt;
		this.firstAt = undefined;
		this.requestAt = undefined;
		if (first === undefined || !(outputTokens > 0)) return undefined;
		const genMs = now - first;
		if (genMs < 100 || outputTokens < 16) return undefined; // too short: tokens arrive in network bursts
		this.output += outputTokens;
		this.genMs += genMs;
		const ttftMs = requested !== undefined ? first - requested : undefined;
		if (ttftMs !== undefined) {
			this.ttftMs += ttftMs;
			this.ttftCount += 1;
		}
		this.last = { tps: outputTokens / (genMs / 1000), ttftMs, output: outputTokens };
		return this.last;
	}

	/** Average over every measured message (tokens-weighted). */
	get average(): number | undefined {
		return this.genMs > 0 ? this.output / (this.genMs / 1000) : undefined;
	}

	get averageTtftMs(): number | undefined {
		return this.ttftCount ? this.ttftMs / this.ttftCount : undefined;
	}
}

/** True for stream events that carry generated content. */
export const isDelta = (type: unknown) => typeof type === "string" && type.endsWith("_delta");

export const fmtTps = (x?: number) => (x === undefined ? "-" : x >= 100 ? x.toFixed(0) : x.toFixed(1));
export const fmtSeconds = (ms?: number) => (ms === undefined ? "-" : `${(ms / 1000).toFixed(1)}s`);
