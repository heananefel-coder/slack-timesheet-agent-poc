# Slack Timesheet Agent

An AI-powered Slack bot that lets you log, review, and submit Salesforce timecards using plain English. Built with Claude (Anthropic), Slack Bolt, and jsforce against a custom PSA-mirror object model.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Data Model](#data-model)
- [Agent Tools](#agent-tools)
- [Project Structure](#project-structure)
- [Setup](#setup)
- [Running the Bot](#running-the-bot)
- [Usage Examples](#usage-examples)
- [Salesforce Metadata](#salesforce-metadata)
- [Known Limitations](#known-limitations)
- [Roadmap](#roadmap)

---

## Overview

| Item | Detail |
|---|---|
| **Purpose** | Replace manual PSA timecard entry with a conversational Slack DM workflow |
| **User** | Single user (Herb) against a Salesforce Developer Edition org |
| **AI Model** | Claude Opus 4.7 (`claude-opus-4-7`) via Anthropic API |
| **Slack Mode** | Socket Mode (no public URL required) |
| **SF Auth** | SF CLI session token (auto-refreshed every 90 min) |
| **Status** | Phases 0–3 complete + submit workflow + per-day descriptions |

---

## Architecture

```
Slack DM
   │
   ▼
Slack Bolt App (Socket Mode)
   │  src/slack/events.js
   ▼
Agent Orchestrator
   │  src/agent/orchestrator.js
   │  — maintains per-channel conversation history
   │  — injects current date into every message
   │  — runs Claude tool-use loop
   ▼
Claude API (claude-opus-4-7)
   │  System prompt: src/prompts/system.md
   │  Tools: query_assignments, preview_timecard,
   │         save_timecard, check_week_hours, submit_week
   ▼
Tool Handlers
   │  src/agent/handlers.js
   ▼
Salesforce Connector
   │  src/salesforce/auth.js   — SF CLI token, 90-min auto-refresh
   │  src/salesforce/queries.js
   │  src/salesforce/timecards.js
   ▼
Salesforce Developer Edition Org
```

---

## Data Model

Custom objects mirror the Certinia PSA structure. To migrate to a real PSA org, swap field API names in `src/config/fieldMap.js`.

### Object Overview

| Custom Object | PSA Equivalent | Purpose |
|---|---|---|
| `Project__c` | `pse__Proj__c` | Projects with a short code for matching |
| `Resource__c` | `Contact` (resource) | Simplified standalone resource |
| `Assignment__c` | `pse__Assignment__c` | Links a Resource to a Project |
| `TimecardHeader__c` | `pse__Timecard_Header__c` | Weekly timecard with daily hours (Mon–Fri) |

### Project__c

| Field | Type | Notes |
|---|---|---|
| `Name` | Text(80) | Project name |
| `ProjectCode__c` | Text(20) | Unique, External ID — used for fuzzy matching (e.g. PFD, INT) |
| `Status__c` | Picklist | Active / Planned / Completed / On Hold |
| `StartDate__c` | Date | |
| `EndDate__c` | Date | |
| `Description__c` | Long Text(500) | Passed to Claude as assignment context |

### Resource__c

| Field | Type | Notes |
|---|---|---|
| `Name` | Text(80) | Resource name |
| `SalesforceUser__c` | Lookup(User) | Links to SF user (future multi-user support) |
| `Email__c` | Email | |
| `IsActive__c` | Checkbox | Default: true |

### Assignment__c

| Field | Type | Notes |
|---|---|---|
| `Name` | Text(80) | e.g. "Herb - PFD Supplier Portal" |
| `Project__c` | Master-Detail(Project__c) | Parent project |
| `Resource__c` | Lookup(Resource__c) | |
| `Status__c` | Picklist | Accepted / Proposed / Closed / Rejected |
| `StartDate__c` | Date | Required |
| `EndDate__c` | Date | Required |
| `PlannedHours__c` | Number(6,2) | Budget hours |

### TimecardHeader__c

| Field | Type | Notes |
|---|---|---|
| `Name` | Auto Number | `TC-{0000}` |
| `Assignment__c` | Lookup(Assignment__c) | |
| `Project__c` | Lookup(Project__c) | Denormalised from assignment |
| `Resource__c` | Lookup(Resource__c) | |
| `StartDate__c` | Date | Monday of the week |
| `EndDate__c` | Date | Friday of the week |
| `MondayHours__c` | Number(4,2) | |
| `TuesdayHours__c` | Number(4,2) | |
| `WednesdayHours__c` | Number(4,2) | |
| `ThursdayHours__c` | Number(4,2) | |
| `FridayHours__c` | Number(4,2) | |
| `MondayDescription__c` | Text(255) | What was worked on |
| `TuesdayDescription__c` | Text(255) | |
| `WednesdayDescription__c` | Text(255) | |
| `ThursdayDescription__c` | Text(255) | |
| `FridayDescription__c` | Text(255) | |
| `TotalHours__c` | Formula(Number) | Sum of Mon–Fri |
| `Status__c` | Picklist | Saved / Submitted / Approved / Rejected — default: Saved |

### Relationships

```
Project__c (1) ──< Assignment__c (M) >── (1) Resource__c
                        │
                        │ (1)
                        ▼
                  TimecardHeader__c (M)
                  also looks up to Project__c and Resource__c (denormalised)
```

---

## Agent Tools

Claude has access to five tools, executed via the Anthropic tool-use loop.

| Tool | Purpose | When Claude calls it |
|---|---|---|
| `query_assignments` | Fetch active assignments from Salesforce | Before any hour logging |
| `preview_timecard` | Generate a formatted hours summary | Always before saving — never skipped |
| `save_timecard` | Create or update TimecardHeader records | Only after user confirms preview |
| `check_week_hours` | Sum all timecards for a week, check ≥ 40h rule | When user asks to submit |
| `submit_week` | Set all Saved timecards to Submitted | Only after check passes AND user confirms |

### Key business rules enforced

- **Preview before save** — `preview_timecard` is always called before `save_timecard`
- **Submit gate** — weekly total must be ≥ 40h to submit; blocks with shortfall message if under
- **Upsert, not duplicate** — saving hours to an existing assignment+week updates the record
- **Status safety** — `save_timecard` always writes `Saved`; only `submit_week` writes `Submitted`
- **One timecard per assignment per week** — consistent with PSA structure

---

## Project Structure

```
slack-timesheet-agent/
├── src/
│   ├── index.js                    # Entry point — Slack Bolt app (Socket Mode)
│   ├── config/
│   │   └── fieldMap.js             # All SF field API names — swap here for PSA migration
│   ├── agent/
│   │   ├── orchestrator.js         # Claude API loop, conversation history, date injection
│   │   ├── tools.js                # Tool definitions for Claude API
│   │   └── handlers.js             # Tool implementation functions
│   ├── salesforce/
│   │   ├── auth.js                 # SF CLI token auth with 90-min auto-refresh
│   │   ├── queries.js              # SOQL query builders
│   │   └── timecards.js            # TimecardHeader CRUD + submit
│   ├── slack/
│   │   ├── events.js               # message.im handler
│   │   ├── actions.js              # Button handlers (Phase 4 — stub)
│   │   └── blocks.js               # Block Kit builders (Phase 4 — stub)
│   ├── prompts/
│   │   └── system.md               # Claude system prompt
│   └── utils/
│       ├── dateHelpers.js          # Week start/end calculators
│       └── logger.js               # Structured console logger
├── scripts/
│   ├── seed-data.apex              # Anonymous Apex to load test data
│   ├── refresh-token.js            # Writes fresh SF token to .env
│   └── test-sf-auth.js             # Diagnostic: tests SF connection + query
├── force-app/main/default/
│   ├── objects/                    # Custom object + field metadata
│   ├── tabs/                       # Custom tabs (4 objects)
│   ├── layouts/                    # Page layouts (4 objects)
│   ├── applications/               # Project Management Lightning app
│   ├── profiles/                   # Admin profile (app visibility)
│   └── permissionsets/             # TimesheetAgent_FullAccess
├── .env                            # Secrets — gitignored
├── .env.example                    # Template for .env
├── sfdx-project.json               # SF CLI project config
└── package.json
```

---

## Setup

### Prerequisites

- Node.js 18+
- Salesforce CLI (`sf`)
- A Salesforce Developer Edition org
- A Slack workspace with a bot app configured

### 1. Clone and install

```bash
git clone <repo-url>
cd slack-timesheet-agent
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Fill in `.env`:

```bash
# Slack
SLACK_BOT_TOKEN=xoxb-...
SLACK_SIGNING_SECRET=...
SLACK_APP_TOKEN=xapp-...

# Anthropic
ANTHROPIC_API_KEY=sk-ant-...

# Salesforce
SF_INSTANCE_URL=https://your-org.my.salesforce.com
SF_RESOURCE_ID=a02...   # Resource__c record Id from seed data
SF_ACCESS_TOKEN=        # Populated by npm run refresh-token
```

### 3. Authenticate Salesforce CLI

```bash
sf org login web --alias dev-sandbox --instance-url https://login.salesforce.com
```

### 4. Deploy Salesforce metadata

```bash
sf project deploy start --source-dir force-app/ --target-org dev-sandbox
```

### 5. Load seed data

```bash
sf apex run --file scripts/seed-data.apex --target-org dev-sandbox
```

Copy the `Resource Id` from the debug log and set `SF_RESOURCE_ID` in `.env`.

### 6. Configure Slack app

In [api.slack.com/apps](https://api.slack.com/apps):

| Setting | Value |
|---|---|
| Socket Mode | Enabled |
| App-Level Token scope | `connections:write` |
| Event subscription | `message.im` |
| Bot Token scopes | `chat:write`, `im:history`, `im:read`, `im:write` |
| App Home → Messages Tab | Enable "Allow users to send messages" |

---

## Running the Bot

### Start (with token refresh)

```bash
npm run refresh-token && npm start
```

The SF access token is valid for ~2 hours. The bot auto-refreshes it internally every 90 minutes while running. Run `npm run refresh-token` again if you restart after a long pause.

### Development (auto-restart on file changes)

```bash
npm run refresh-token && npm run dev
```

---

## Usage Examples

### Log hours

```
log 8h PFD Monday and Tuesday — architecture review
log 4h internal Wednesday — team standup and admin
```

### Log a full week

```
log 8h PFD every day this week
```

### Check what's logged

```
what projects am I on?
show my assignments
```

### Submit timesheet

```
submit my timesheet
submit this week
```

The bot will check total hours ≥ 40h before allowing submission. If under, it will tell you the shortfall.

### Reset conversation

```
reset
```

Clears conversation history for the current channel.

---

## Salesforce Metadata

All metadata is in `force-app/` and deployable via SF CLI.

| Metadata | Description |
|---|---|
| 4 custom objects | Project, Resource, Assignment, TimecardHeader |
| 4 custom tabs | One per object |
| `ProjectManagement` Lightning app | All 4 tabs, default for System Admin |
| Page layouts | All fields shown for each object |
| `TimesheetAgent_FullAccess` permission set | CRUD + FLS on all custom objects/fields |

### PSA migration

To point the bot at a real Certinia PSA org, update the field API names in `src/config/fieldMap.js`. No other code changes required.

---

## Known Limitations

| Limitation | Notes |
|---|---|
| Single user | `SF_RESOURCE_ID` is hardcoded to Herb's Resource record |
| SF token refresh | Requires SF CLI to be authenticated on the same machine |
| No Block Kit buttons | Confirmation is text-based ("yes" / "no") — Phase 4 |
| Local hosting only | Runs on localhost via Socket Mode — no public URL required |
| No persistent state | Conversation history is in-memory, cleared on restart |

---

## Roadmap

| Phase | Feature | Status |
|---|---|---|
| 0 | Salesforce metadata + seed data | ✅ Done |
| 1 | Slack bot + Claude integration | ✅ Done |
| 2 | Read assignments from Salesforce | ✅ Done |
| 3 | Write timecards to Salesforce | ✅ Done |
| — | Submit workflow (≥ 40h gate) | ✅ Done |
| — | Per-day descriptions | ✅ Done |
| — | Project Management Lightning app | ✅ Done |
| 4 | Block Kit approval buttons | 🔲 Planned |
| 5 | Weekly summary ("show my week") | 🔲 Planned |
| 5 | Friday reminder if hours < 40h | 🔲 Planned |
| — | JWT Bearer auth (no CLI dependency) | 🔲 Planned |
| — | Cloud hosting (Railway / Render) | 🔲 Planned |
| — | Multi-user support | 🔲 Planned |
