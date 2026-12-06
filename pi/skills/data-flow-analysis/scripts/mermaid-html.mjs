#!/usr/bin/env node
// Turn a markdown report with Mermaid diagrams into a standalone HTML page
// (dark theme, zoomable diagrams) - handy for big diagrams.
//
//   node mermaid-html.mjs report.md [out.html] [--open]
//
// The page loads marked + mermaid from a CDN when opened (needs internet).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith("--"));
if (!input) {
	console.error("usage: mermaid-html.mjs report.md [out.html] [--open]");
	process.exit(2);
}
const output = args.filter((a) => !a.startsWith("--"))[1] ?? input.replace(/\.(md|markdown)$/i, "") + ".html";
const markdown = fs.readFileSync(input, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "");
const title = (markdown.match(/^#\s+(.+)$/m)?.[1] ?? path.basename(input)).replace(/</g, "&lt;");

// The markdown goes into the page as a JS string. Escape every '</' (as '<\/', a valid JS
// escape) so a report cannot close the script tag it is embedded in.
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: dark; --bg:#181616; --fg:#c5c9c5; --muted:#7a8382; --accent:#8ba4b0; --panel:#0d0c0c; --border:#393836; }
  body { background:var(--bg); color:var(--fg); font:15px/1.6 system-ui, sans-serif; margin:0; }
  main { max-width:1200px; margin:0 auto; padding:2rem; }
  h1,h2,h3 { color:var(--accent); } a { color:var(--accent); }
  code, pre { font-family:ui-monospace, monospace; background:var(--panel); border-radius:4px; }
  code { padding:.1em .3em; } pre { padding:1rem; overflow:auto; border:1px solid var(--border); }
  table { border-collapse:collapse; margin:1rem 0; display:block; overflow:auto; }
  th, td { border:1px solid var(--border); padding:.35rem .6rem; text-align:left; vertical-align:top; }
  th { background:var(--panel); }
  .diagram { border:1px solid var(--border); border-radius:6px; background:var(--panel); margin:1rem 0; overflow:auto; cursor:zoom-in; padding:1rem; }
  .diagram.zoomed { position:fixed; inset:1rem; z-index:10; cursor:zoom-out; }
  .diagram svg { max-width:none !important; height:auto; }
  .hint { color:var(--muted); font-size:.85em; }
</style></head>
<body><main><p class="hint">Click a diagram to enlarge it; scroll inside it to pan. Source: ${input.replace(/</g, "&lt;")}</p><div id="content"></div></main>
<script type="module">
import { marked } from "https://cdn.jsdelivr.net/npm/marked@15/lib/marked.esm.js";
import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
const source = ${JSON.stringify(markdown).replace(/<\//g, "<\\/")};
const content = document.getElementById("content");
content.innerHTML = marked.parse(source);
for (const code of content.querySelectorAll("pre > code.language-mermaid")) {
  const div = document.createElement("div");
  div.className = "diagram mermaid";
  div.textContent = code.textContent;
  code.parentElement.replaceWith(div);
}
mermaid.initialize({ startOnLoad: false, theme: "dark", securityLevel: "strict", flowchart: { curve: "basis", useMaxWidth: false }, sequence: { useMaxWidth: false } });
await mermaid.run({ querySelector: ".mermaid" });
for (const d of document.querySelectorAll(".diagram")) d.addEventListener("click", () => d.classList.toggle("zoomed"));
</script></body></html>
`;
fs.writeFileSync(output, html, "utf8");
console.log(`wrote ${output}`);
if (args.includes("--open")) spawn("xdg-open", [output], { detached: true, stdio: "ignore" }).unref();
