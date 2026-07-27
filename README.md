# Multi-agent research assistant (Gemini + DuckDuckGo)

A small TypeScript CLI that makes its orchestration visible: a coordinator plans research, independent researchers search in parallel, then a summarizer combines their reports.

## Setup

1. Install Node.js 18 or newer, then run `npm install` inside this folder.
2. Copy `.env.example` to `.env` and replace `your-key-here` with a Gemini API key from Google AI Studio.
3. Run `npm start -- "How do heat pumps reduce home emissions, and what limits their adoption?"`.

The project uses the current `@google/genai` SDK and `gemini-3.6-flash`, the current Flash default checked in Google AI documentation/model picker (July 2026). If your own AI Studio picker lists a newer free-tier Flash model, change the one `MODEL` constant in `src/gemini.ts`.

## Why this is explicit orchestration

Gemini does not provide an equivalent to an SDK that delegates work to subagents with built-in parallelism and context isolation. The coordinator, researcher, and summarizer are therefore three differently configured calls to the same model, explicitly sequenced in `src/run.ts`. It is more code than an autonomous agent loop, but each decision is visible and easy to explain.

The coordinator returns a JSON-schema plan rather than free text because no model-driven delegation tool is deciding work here: code needs a deterministic list to dispatch. The researcher calls use `Promise.allSettled`, not `Promise.all`, so a failed search or 429 does not cancel useful reports from other researchers. The summarizer receives both successes and failure strings, making any gap visible in its final answer.

## Why DuckDuckGo HTML

DuckDuckGo has no official general-purpose search API for this use case, so the project parses its lightweight HTML results page with Cheerio. That requires no key, but it is genuinely fragile: DDG can change markup or block a request without warning. `SIMULATE_SEARCH_FAILURE` does not invent a theoretical issue; it makes that real production risk reproducible for a demo.

## Demo questions

- `npm start -- "How do heat pumps reduce home emissions, and what limits their adoption?"`
- `npm start -- "What are the privacy benefits and performance trade-offs of edge AI in healthcare devices?"`

Gemini Flash free tiers are roughly 10–15 requests per minute. One run makes about 4–5 calls, but two rapid demos can still cause a 429. Leave a few seconds between runs; a researcher 429 is handled like any other researcher failure.

## Failure-case demo

1. Set `SIMULATE_SEARCH_FAILURE=true` in `.env`.
2. Rerun either example command.
3. The terminal shows each researcher fail, while the summarizer still produces an answer and explicitly describes the research gap.
4. Set it back to `false` afterwards.
