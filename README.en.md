English · **[简体中文](README.md)**

# dossier

> Point at a project, get a dossier.

[![License](https://img.shields.io/badge/license-MIT-3da639?style=flat)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-3c873a?style=flat)](https://nodejs.org)
[![Agent Skill](https://img.shields.io/badge/agent-skill-6e40c9?style=flat)](#)
[![tests](https://github.com/miaoQ777/dossier/actions/workflows/test.yml/badge.svg)](https://github.com/miaoQ777/dossier/actions/workflows/test.yml)

Not a leaderboard. Not "trending this week".

Use it when you already know *which* thing you're looking at, but haven't seen through it yet. dossier doesn't pick for you — it does the looking, so your decision has something to stand on.

> **Note:** the report follows the language you write in — ask in English, Japanese or Chinese and you get that language, with the same block structure. A bare repo name carries no language signal, so it falls back to Chinese.

## Install

```bash
git clone https://github.com/miaoQ777/dossier ~/.dsh/skills/dossier
```

| Tool | skills directory |
|---|---|
| DeepSeek Harness | `~/.dsh/skills/dossier` |
| Claude Code | `~/.claude/skills/dossier` |
| Other | its own skills directory |

Requires Node 18+. Zero dependencies — `probe.mjs` only uses the built-in `fetch`. Takes effect on drop-in, no restart.

## Use

Just say the name:

```
dossier stablyai/orca
```

Or in plain language:

- "What is Craft Anything, is it any good?"
- "Is this GitHub project worth using?"
- "How does Grill me differ from Superpowers?"
- "`ollama` or `llama.cpp` — which one?"

Names collide constantly (`orca` matches at least five different things). It lists candidates and waits for you to pick — it will not silently choose the one with the most stars. If an archive already exists for that name, it asks whether you want the old one or fresh data.

## What the output looks like

Excerpt from a `stablyai/orca` report (fetched 2026-12-05):

> ### What this is
> A desktop app that runs on your machine, plus a mobile remote. Not a CLI — you get a window.
>
> ### Prerequisites
> - **Hardware**: none
> - **Dependencies**: external — install Node yourself (README says `Node 20 or newer`)
> - **OS**: macOS / Windows / Linux
> - **Account / payment**: required. Agents run on your own subscription
> - **Time to first result**: ~10 minutes
>
> ### Pitfalls
> - **Legacy orchestration commands are dead.** Verbatim from the docs: `Legacy commands retired — orca orchestration run and run-stop perform no effects.`
> - **Issue comment coverage 0.07** (11-issue sample). Most issues get no maintainer reply.
>
> ### Default action
> Hold off. Its value is running several agents side by side — a solo workflow won't reach it.

Every claim carries a source. If a number isn't available, the report says "not retrieved" instead of inventing one.

## Why you can trust it

Two things, not "I read the README once".

**① Data comes only from official endpoints**

| Source | What | Token |
|---|---|---|
| `api.github.com` | repo, issues, releases, commit cadence, root tree, README headings | no (60 req/h unauthenticated) |
| `registry.npmjs.org` | package info, weekly downloads | no |
| `pypi.org/pypi/<pkg>/json` | package info, publish dates | no |

**② Judgement rules are fixed, not vibes**

Five dimensions (activity, maturity, adoption, maintainability, onboarding cost), each with explicit thresholds and boundary tests. Evidence is graded A/B/C/D; anything unverified must be marked C. Three wording bans exist specifically to kill sentences that *look* like conclusions:

- author concentration **is not** team size — you may only write "the top 3 authors account for 69% of the last 100 commits"
- comment coverage **is called** "issue comment coverage", never "maintainer response rate"
- having a git tag **is not** having a release

## Output

Written into **your current working directory**, not into the skill folder. The skill is a tool; the artifacts belong to the project you're working on.

```
your-project/.dossier/archive/<owner>__<repo>.md
your-project/.dossier/index.md
```

Only those two are artifacts. Raw API JSON, temp scripts and downloaded sources are never persisted.

## Limits

- **Star velocity** — GitHub exposes only the current count, no history. Deltas require your own daily snapshots.
- **Closed source** — for large-company internal tools, only the open-sourced slice is checkable.
- **Pure concepts** — "what is RAG" doesn't trigger; that's not this skill's job.
- **Chinese social platforms** — Xiaohongshu, Douyin, WeChat public accounts aren't reachable; only GitHub issues and official docs.
- **Desktop apps and SaaS** — analyzed only when an official repo or package can be verified; otherwise it says so.

## FAQ

**Does it cost anything?**
No. All three endpoints are free; 60 requests/hour unauthenticated, and one analysis costs 7–8 requests. Set `GITHUB_TOKEN` to lift the limit.

**Will it touch my project?**
It creates one directory: `.dossier/`.

**Can I get the report in English?**
Yes. The report follows the language you ask in — English question, English report; Japanese question, Japanese report. Block names are translated by the model; the structure stays identical. A bare repo name alone won't switch it, so that case falls back to Chinese.

**Why is this repo almost all JavaScript?**

GitHub's language bar counts code files only — Markdown is excluded. `SKILL.md` plus `references/` is 546 lines and contributes zero pixels to that bar; the code is what lives in `scripts/`, so the proportion leans JavaScript (`deploy.ps1` accounts for its own small PowerShell slice).

That bar is also computed asynchronously by GitHub and can stall on a single push. While the code was changing it sat frozen at 13,027 bytes from the very first commit: `GET /repos/miaoQ777/dossier/languages` returned `{"JavaScript":13027}`, identical to `git cat-file -s 5af4945:scripts/probe.mjs`. After switching to SSH pushes GitHub recomputed it on its own.

So if that number stops moving, suspect GitHub's derived stats before you suspect the code. The code is in `scripts/`; `node --test scripts/rubric.test.mjs scripts/probe.test.mjs` proves it.

## Layout

```
dossier/
  SKILL.md                     main logic: steps, hard rules, self-checks
  references/scoring.md        how to read the five dimensions, when the baseline may be overridden
  references/report-format.md  which blocks a report uses, and how to avoid filler
  scripts/probe.mjs            data fetcher + baseline, zero dependencies
  scripts/rubric.mjs           thresholds and rules (single source of truth)
  scripts/rubric.test.mjs      boundary tests for the judgement rules
  scripts/probe.test.mjs       tests for fetching and parsing (normalisation, candidate filtering)
  deploy.ps1                   copy into ~/.dsh/skills/dossier and verify hashes
  CHANGELOG.md                 what changed in each version
  CONTRIBUTING.md              read before you change anything
```

## Version

Semantic versioning. What changed and why lives in [CHANGELOG.md](CHANGELOG.md).

## License

MIT
