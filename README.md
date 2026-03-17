# runrobot

Open-source reference client for the private RunRobot simulator API.

This repo includes:
- the public marketing homepage
- the arena UI for side-by-side simulator comparison
- the public leaderboard UI
- the public `elo.ts` implementation used to explain rating behavior
- public frontend-side API types

Current public asset packs:
- `parkour-v1`
- `parkour-splat-v1`

This repo does not include:
- simulator orchestration
- session serving
- raw vote storage
- anti-abuse or anti-cheat systems
- private backend infrastructure

## Boundary

`runrobot-cloud` is the canonical production system. It owns:
- `runrobot.sh`
- `/dashboard`
- `/v1/*`
- official `/leaderboard`
- arena orchestration
- production votes, filtering, and ranking

This repo is intentionally thinner:
- it demonstrates UI and client-side integration
- it can render a leaderboard by calling the production API
- it does not own the official ranking implementation

## Local development

Install:

```bash
pnpm install
```

Run locally:

```bash
pnpm dev --port 3200
```

Build:

```bash
pnpm build
```

## Local env

The public client expects these local env vars:

- `RUNROBOT_API_BASE_URL`
- `NEXT_PUBLIC_RUNROBOT_API_BASE_URL`
- `RUNROBOT_ARENA_API_TOKEN`

Common setups:

- point at local cloud app:
  - `http://127.0.0.1:3100/v1`
- point at production API:
  - `https://runrobot.sh/v1`

## Official leaderboard

The official leaderboard lives on:

- `https://runrobot.sh/leaderboard`
- `https://runrobot.sh/v1/leaderboard`

The leaderboard page in this repo is a reference client. `elo.ts` is educational and should not be treated as the canonical production ranking method.
