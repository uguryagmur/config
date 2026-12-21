#!/usr/bin/env python3
"""Multi-turn agent-like test: checks that follow-up turns reuse the prompt cache."""
import json, os, sys, time, urllib.request, glob

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8080"
docs = "".join(open(f).read() for f in sorted(glob.glob(
    os.path.expanduser("~/.pi/agent/install/releases/*/node_modules/@earendil-works/pi-coding-agent/docs/*.md")))[:6])
SYSTEM = "You are a coding assistant. Reference documentation follows.\n\n" + docs[:60000]

def chat(messages, max_tokens=150):
    body = {"messages": messages, "max_tokens": max_tokens, "temperature": 0.7, "top_p": 0.8, "top_k": 20,
            "chat_template_kwargs": {"enable_thinking": False}}
    t = time.time()
    req = urllib.request.Request(URL + "/v1/chat/completions", json.dumps(body).encode(),
                                 {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=1800) as r:
        d = json.load(r)
    tm = d["timings"]
    print(f"  wall={time.time()-t:6.1f}s prompt_n={tm['prompt_n']:6d} cached={tm.get('cache_n', '?'):>6} "
          f"pp={tm['prompt_per_second']:6.1f} t/s tg={tm['predicted_per_second']:5.1f} t/s", flush=True)
    return d["choices"][0]["message"]["content"]

msgs = [{"role": "system", "content": SYSTEM}]
for q in ["List the document titles you were given.", "Which one is about extensions? One sentence.",
          "Name one config option mentioned anywhere.", "Thanks. Answer 'ok'."]:
    msgs.append({"role": "user", "content": q})
    print(f"turn {len(msgs)//2}:")
    msgs.append({"role": "assistant", "content": chat(msgs)})
