#!/usr/bin/env node
// deepinfra-models.mjs - manage the "deepinfra" provider in pi/models.json from DeepInfra's
// public model list (https://api.deepinfra.com/v1/openai/models: prices, context, tags).
//
//   node pi/scripts/deepinfra-models.mjs list [filter]   chat models DeepInfra serves, with prices
//   node pi/scripts/deepinfra-models.mjs add <id>...     add models (e.g. deepseek-ai/DeepSeek-V4.1-Flash)
//   node pi/scripts/deepinfra-models.mjs remove <id>...  remove models
//   node pi/scripts/deepinfra-models.mjs refresh         update name/prices/context/images of the
//                                                        configured models; compat and thinking kept
//
// New entries get compat settings from the model's tags and family (FAMILY below). Edit an
// entry by hand afterwards if a model needs something else; refresh keeps those edits.
// Then /reload in pi (or reopen /model).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "models.json");
const PROVIDER = "deepinfra";
const PROVIDER_DEF = {
	name: "DeepInfra",
	baseUrl: "https://api.deepinfra.com/v1/openai",
	api: "openai-completions",
};
const MAX_OUT = 131072; // DeepInfra reports max_tokens = context; cap the answer length pi may ask for.

// Thinking/compat per model family (checked live against DeepInfra; see docs/pi-models.md "DeepInfra").
// Base for every model: OpenAI-compatible chat completions without OpenAI-only fields.
const BASE_COMPAT = { supportsStore: false, supportsDeveloperRole: false, maxTokensField: "max_tokens", supportsStrictMode: false };
const FAMILY = [
	// Models that must get their earlier reasoning back with tool calls (as on their own APIs).
	{ match: /deepseek|kimi|glm|minimax/i, compat: { requiresReasoningContentOnAssistantMessages: true } },
];
// Models tagged "reasoning_effort": low/medium/high, "none" turns thinking off.
const EFFORT_MAP = { off: "none", minimal: null, low: "low", medium: "medium", high: "high", xhigh: null, max: null };
// Reasoning models without that tag think on every request; offer one level so pi does not
// pretend to control it.
const ALWAYS_THINKS_MAP = { off: null, minimal: null, low: null, medium: null, high: "high", xhigh: null, max: null };

async function catalog() {
	const res = await fetch("https://api.deepinfra.com/v1/openai/models", { signal: AbortSignal.timeout(30000) });
	if (!res.ok) throw new Error(`DeepInfra model list: HTTP ${res.status}`);
	const { data } = await res.json();
	return data.filter((m) => (m.metadata?.tags ?? []).includes("chat"));
}

function facts(m) {
	const md = m.metadata ?? {};
	const p = md.pricing ?? {};
	const tags = md.tags ?? [];
	const r = (x) => Math.round((x ?? 0) * 1e4) / 1e4;
	return {
		name: `${m.id.split("/").pop()} (DeepInfra)`,
		input: tags.includes("vision") ? ["text", "image"] : ["text"],
		cost: { input: r(p.input_tokens), output: r(p.output_tokens), cacheRead: r(p.cache_read_tokens ?? p.input_tokens), cacheWrite: 0 },
		contextWindow: md.context_length ?? 131072,
		// at most a quarter of the context, so a long answer never crowds out the conversation
		maxTokens: Math.min(md.max_tokens ?? MAX_OUT, MAX_OUT, Math.floor((md.context_length ?? 131072) / 4)),
	};
}

function newEntry(m) {
	const tags = m.metadata?.tags ?? [];
	const compat = { ...BASE_COMPAT };
	for (const f of FAMILY) if (f.match.test(m.id)) Object.assign(compat, f.compat);
	const entry = { id: m.id, ...facts(m), reasoning: tags.includes("reasoning") || tags.includes("reasoning_effort") };
	if (tags.includes("reasoning_effort")) {
		compat.supportsReasoningEffort = true;
		entry.thinkingLevelMap = EFFORT_MAP;
	} else if (entry.reasoning) {
		compat.supportsReasoningEffort = false;
		entry.thinkingLevelMap = ALWAYS_THINKS_MAP;
	}
	entry.compat = compat;
	return entry;
}

function load() {
	const doc = JSON.parse(fs.readFileSync(FILE, "utf8"));
	doc.providers ??= {};
	doc.providers[PROVIDER] = { ...PROVIDER_DEF, ...doc.providers[PROVIDER] };
	doc.providers[PROVIDER].models ??= [];
	return doc;
}
function save(doc) {
	const tmp = `${FILE}.tmp`;
	fs.writeFileSync(tmp, `${JSON.stringify(doc, null, 2)}\n`);
	fs.renameSync(tmp, FILE);
}
const usd = (x) => `$${x.toFixed(2)}`;

const [cmd, ...args] = process.argv.slice(2);
try {
	if (cmd === "list") {
		const filter = (args[0] ?? "").toLowerCase();
		const have = new Set(load().providers[PROVIDER].models.map((m) => m.id));
		for (const m of (await catalog()).filter((m) => m.id.toLowerCase().includes(filter))) {
			const f = facts(m);
			const tags = (m.metadata?.tags ?? []).filter((t) => ["reasoning", "reasoning_effort", "vision"].includes(t));
			console.log(`${have.has(m.id) ? "*" : " "} ${m.id.padEnd(48)} ${usd(f.cost.input).padStart(6)} / ${usd(f.cost.output).padEnd(7)} ${String(Math.round(f.contextWindow / 1024)).padStart(5)}K  ${tags.join(",")}`);
		}
		console.log("\n* = configured; prices per million tokens in/out");
	} else if (cmd === "add" || cmd === "remove" || cmd === "refresh") {
		const doc = load();
		const prov = doc.providers[PROVIDER];
		if (cmd === "remove") {
			const before = prov.models.length;
			prov.models = prov.models.filter((m) => !args.includes(m.id));
			console.log(`removed ${before - prov.models.length}`);
		} else {
			const cat = new Map((await catalog()).map((m) => [m.id, m]));
			if (cmd === "add") {
				if (!args.length) throw new Error("add: give one or more model ids (see: list)");
				for (const id of args) {
					const m = cat.get(id);
					if (!m) throw new Error(`${id}: not a DeepInfra chat model (ids are case-sensitive; see: list)`);
					const i = prov.models.findIndex((x) => x.id === id);
					if (i >= 0) console.log(`${id}: already configured (refresh updates prices)`);
					else (prov.models.push(newEntry(m)), console.log(`added ${id}`));
				}
			} else {
				for (const e of prov.models) {
					const m = cat.get(e.id);
					if (!m) console.log(`warning: ${e.id} is no longer listed by DeepInfra`);
					else Object.assign(e, facts(m));
				}
				console.log(`refreshed ${prov.models.length} models`);
			}
		}
		save(doc);
	} else {
		console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
		process.exit(cmd ? 2 : 0);
	}
} catch (e) {
	console.error(`deepinfra-models: ${e.message}`);
	process.exit(1);
}
