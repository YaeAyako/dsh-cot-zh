# dsh-cot-zh

> Real-time English → Simplified Chinese translation of DSH's visible reasoning (thinking) stream. No API key, no DeepSeek API calls, ~14 KB.

![license](https://img.shields.io/badge/license-MIT-blue)
![version](https://img.shields.io/badge/version-0.1.0-blue)
![size](https://img.shields.io/badge/bundle-~14%20KB-brightgreen)
![platform](https://img.shields.io/badge/platform-DSH%20Desktop%20%2F%20Web-black)

[中文](README.md)
> [How to install](#install) · [Why not make the model think in Chinese](#why-not-make-the-model-think-in-chinese)

## What it is

A [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/dsh) plugin that replaces the `conversation.chat.reasoning.body` slot and translates the model's English reasoning stream into Simplified Chinese as it arrives. The original English stays one click away.

Goals:

- **Free** — no DeepSeek API, no keyed translation service;
- **Unobtrusive** — incremental translation while reasoning streams, instant fallback to the original on failure;
- **Tiny** — ~8 KB client + ~4.6 KB host, zero runtime dependencies.

## Features

- Incremental, sentence-aware translation (debounced at 500 ms, forced catch-up at 1600 ms, tail completion at the end);
- Original / Chinese toggle, preference persisted in `localStorage`;
- Two-level cache: 24 entries in the client, 100 sha256-keyed LRU entries in the host;
- 12,000-char request cap, 3,500-char sentence-boundary chunks, 15 s timeout;
- Loopback-only host route guarded by a custom request header;
- Inline failure reasons (`http 429`, `bad-response`, …) without hiding the original text;
- Display-layer only: reasoning, tool calls and history are untouched.

## Why not make the model think in Chinese

1. **Tokens** — DeepSeek models reason natively in English; code, identifiers and API names embed directly. Forcing Chinese usually adds translation round-trips and mixed-language turns, costing extra tokens and latency on long chains. Keeping English reasoning and translating the *display* decouples thinking from reading.
2. **Ambiguity** — Long chains suffer from pronoun/reference drift ("it", "the former", "that branch"). English anchors like function names and error codes stay unambiguous; translation is a subtitle, never a rewrite, and the original is always one click away.
3. **Stability** — English chain-of-thought is closer to the model's training distribution; forced language switching introduces self-correction and redundancy.
4. **Zero behavioural change** — a failed translation falls back to English; copy always copies the original; history and tool calls are unaffected.
5. **Cost & privacy** — translation requests go from the local host to Microsoft's anonymous Bing endpoint; no key, no DeepSeek calls, no telemetry, nothing persisted.

> Nuance: for purely Chinese writing tasks, Chinese reasoning can be natural. This plugin serves the common case where the model already thinks in English.

## How it works

```
reasoning.body slot (client.js)
        │ POST /cot-zh/translate { "t": "..." }
        ▼
Host index.js  ─ loopback + x-cot-zh only, chunking, LRU cache, 15 s timeout
        ▼
https://edge.microsoft.com/translate/translatetext?to=zh-Hans  (anonymous)
```

DSH Desktop serves the UI from the `dsh-app://app` custom scheme and forwards unknown paths to the host — which is why the client uses a relative URL and never needs to know the port.

## Install

Requires a running DSH Desktop (or Web GUI) and network access to `edge.microsoft.com`. No build step, no dependencies.

1. Get this folder onto your machine;
2. Ask DSH: *"Install `C:\path\to\dsh-cot-zh` as a bundle with plugin_manager and enable it."* — or use the plugin manager UI ("Install bundle" → pick this folder);
3. Enable the plugin if needed;
4. Refresh the page (`Ctrl+R`) or restart DSH Desktop.

The plugin appears as **dsh-cot-zh** / 「思考过程翻译」.

## Usage

Open any conversation with a visible reasoning block and expand it. Chinese is shown by default; click 原文 to see English and 中文 to switch back. The choice is remembered.

## Privacy and limits

- Only the reasoning text chunks are sent to Microsoft's anonymous Bing endpoint — no session IDs, prompts or tool results;
- The endpoint is an unofficial web API: it may throttle (429) or change without notice; do not use it for sensitive data;
- English → Simplified Chinese only; mostly-Chinese reasoning is displayed as-is;
- Translation quality depends on Bing; results are not persisted beyond the in-memory cache;
- Verified on DSH Desktop (`dsh-app://`) and Web GUI; macOS/Linux untested.

## Versioning

This project follows SemVer. Current release: **v0.1.0** — the first working release (slot replacement, Bing-backed host route, incremental translation, toggle, caches, diagnostics). See [CHANGELOG.md](CHANGELOG.md) for details and [README.md](README.md) for the roadmap (settings, multi-language targets, pluggable providers, glossary, platform verification).

## Development

```bash
node --check client.js   # Node 22+
node --check index.js
```

Debug the host route (port from the DSH page URL):

```bash
curl -X POST http://127.0.0.1:<port>/cot-zh/translate \
  -H 'content-type: application/json' -H 'x-cot-zh: 1' \
  --data '{"t":"Let me check the logs first."}'
# → {"z":"让我先检查日志。"}
```

See the Chinese README for the full file layout and tuning constants.

## License

[MIT](LICENSE)

## Disclaimer

Not affiliated with or endorsed by Microsoft or DeepSeek. The translation endpoint is a third-party web interface, not an official public API; assess stability and compliance before use.
