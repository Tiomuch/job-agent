# job-agent

A daily pipeline that collects job vacancies, filters them, assesses them with an LLM against a personal profile, and tracks applications in Google Sheets.

TypeScript, Node.js 22, Zod, Vitest, Google Sheets API, GitHub Actions.

![Vacancies with LLM verdicts](docs/sheet.png)

## How it works

1. **Collect**: official DOU RSS feeds.
2. **Rules**: hard rejections only for explicit deal-breakers; everything else affects the score.
3. **LLM assessment**: structured output (`no` / `maybe` / `strong`) with deal-breakers and concerns.
4. **Agent**: for `maybe` and `strong`, the model can call a tool that reads the employer's DOU page to find the company size. A small company caps the verdict at `maybe`.
5. **Track**: `New` (today), `Main` (archive), `Rejected` (with reasons).

Vacancies rejected by the LLM stay in `New`, at the bottom, so its mistakes remain visible.

```mermaid
flowchart LR
  A[DOU RSS] --> B{Rules}
  B -->|reject| R[Rejected]
  B --> C[LLM assessment]
  C -->|maybe / strong| D[Company size agent]
  C -->|no| E[Google Sheets]
  D --> E
```

## Design decisions

- **Idempotent daily run**: running twice a day does not duplicate rows.
- **Fail soft**: if the LLM or the agent fails, the vacancy is still saved.
- **Provider-agnostic**: any OpenAI-compatible endpoint, configured through environment variables.
- **Bounded agent**: at most 3 steps, and the model cannot choose which URL is fetched.
- **No service account keys**: Workload Identity Federation in CI, impersonation locally.

## Evaluation

106 vacancies labeled by hand (0 = no, 1 = worth a look, 2 = good fit): 72 for tuning, 34 held out. 25 are labeled 1 or 2. The key metric is **missed good vacancies**: most labels are 0, so accuracy alone is misleading.

| Model (reasoning effort) | Missed good | False strong | Exact match |
|---|---|---|---|
| **Gemini 3.5 Flash-Lite (medium)** | **3** | **0** | 78% |
| Gemini 3.5 Flash-Lite (low) | 11 | 0 | 75% |
| Grok 4.3 (default) | 4 | 0 | 80% |
| Grok 4.3 (low) | 6 | 1 | 77% |
| Grok 4.3 (none) | 13 | 0 | 81% |
| Qwen 3.5 9B, local (none) | 13 | 1 | 77% |

Gemini medium was chosen: fewest missed vacancies, on a free tier.

```mermaid
xychart-beta
  title "Missed good vacancies out of 25 (lower is better)"
  x-axis ["Gemini med", "Grok default", "Grok low", "Gemini low", "Grok none", "Qwen none"]
  y-axis "Missed" 0 --> 15
  bar [3, 4, 6, 11, 13, 13]
```

### Limitations

- The dataset is small and reflects one person's preferences.
- Some labels were revised after reviewing model disagreements, which can inflate tuning results.
- The hold-out set was also used to compare models, so it is no longer fully independent.
- Company size detection has no eval yet.

## Setup

```bash
npm ci
```

`.env`:

```
SHEET_ID=
LLM_API_KEY=
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
LLM_MODEL=gemini-3.5-flash-lite
LLM_REASONING_EFFORT=medium
```

Put your candidate profile in `profile.md` (git-ignored). Google access uses Application Default Credentials.

## Commands

| Command | Purpose |
|---|---|
| `npm run sheets:setup` | Set up the spreadsheet |
| `npm run daily` | Run the daily pipeline |
| `npm run check:inactive` | Mark closed vacancies in `Main` |
| `npm run eval:export` | Export labels from the sheet |
| `npm run eval:rules` | Evaluate the rules |
| `npm run eval:llm` | Evaluate the LLM |
| `npm test` | Run tests |

## Automation

GitHub Actions runs typecheck, tests and the daily job on a schedule. Secrets: `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `SHEET_ID`, `LLM_API_KEY`, `PROFILE_MD`.