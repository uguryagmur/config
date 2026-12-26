/**
 * The Qwen model runs on somebody else's server, so how much context it serves can change without
 * notice. At startup pi asks the server (`GET <baseUrl>/models`) and uses that number; when nothing
 * answers, the `contextWindow` of pi/models.json stays. A server started after pi needs `/reload`.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { type ExtensionAPI, getAgentDir } from "@earendil-works/pi-coding-agent";

export const PROVIDER = "qwen-local"; // the id is historical; auth.json stores the key under it
const TIMEOUT_MS = 2000;

const readJson = (file: string): any => {
	try {
		return JSON.parse(readFileSync(file, "utf8"));
	} catch {
		return undefined;
	}
};

/** The window a model list reports for `id` (or an alias of it); servers name the field differently. */
export function servedWindow(list: any, id: string): number | undefined {
	const want = id.toLowerCase();
	const entry = (Array.isArray(list?.data) ? list.data : []).find((m: any) => [m?.id, ...(m?.aliases ?? [])].some((n) => String(n).toLowerCase() === want));
	const n = entry?.context_length ?? entry?.meta?.n_ctx ?? entry?.max_model_len ?? entry?.context_window;
	return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function contextWindow(pi: ExtensionAPI) {
	if (process.env.PI_OFFLINE) return;
	const provider = readJson(path.join(getAgentDir(), "models.json"))?.providers?.[PROVIDER];
	if (!provider?.baseUrl || !provider.models?.length) return;
	// the key pi itself would send there
	const stored = readJson(path.join(getAgentDir(), "auth.json"))?.[PROVIDER];
	const key = stored?.type === "api_key" ? stored.key : provider.apiKey;
	let list: unknown;
	try {
		const res = await fetch(`${provider.baseUrl}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!res.ok) return;
		list = await res.json();
	} catch {
		return;
	}
	const models = provider.models.map((m: any) => ({ ...m, compat: { ...provider.compat, ...m.compat }, contextWindow: servedWindow(list, m.id) ?? m.contextWindow }));
	if (models.every((m: any, i: number) => m.contextWindow === provider.models[i].contextWindow)) return;
	// an extension's model list replaces the one of models.json, so it carries every field over
	pi.registerProvider(PROVIDER, { baseUrl: provider.baseUrl, api: provider.api, models });
}
