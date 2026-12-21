#!/usr/bin/env python3
"""Send fixed prompts to a running llama server and print decode speed + draft acceptance."""
import json, sys, urllib.request

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8080"
PROMPTS = {
    "code": "Write a Python module implementing an LRU cache class with get/put, type hints, docstrings and unittest tests.",
    "prose": "Explain in detail how a mixture-of-experts transformer routes tokens to experts and why it is efficient.",
}

def run(prompt, temp):
    body = {
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 400, "temperature": temp, "top_p": 0.95, "top_k": 20, "min_p": 0.0,
        "seed": 1, "chat_template_kwargs": {"enable_thinking": False},
    }
    req = urllib.request.Request(URL + "/v1/chat/completions", json.dumps(body).encode(),
                                 {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        t = json.load(r)["timings"]
    acc = ""
    if t.get("draft_n"):
        acc = f" accept={t['draft_n_accepted']}/{t['draft_n']} ({t['draft_n_accepted']/t['draft_n']:.2f})"
    return f"pp={t['prompt_per_second']:.1f} t/s  tg={t['predicted_per_second']:.1f} t/s  n={t['predicted_n']}{acc}"

run("hi", 0.0)  # warmup
for temp in (0.0, 0.7):
    for name, p in PROMPTS.items():
        print(f"temp={temp} {name:5s} {run(p, temp)}", flush=True)
