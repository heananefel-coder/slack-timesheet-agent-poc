# Slack Timesheet Agent — Technical Specification

**Version:** 1.0 | **Date:** April 2026 | **Author:** Herb | **Classification:** Internal / POC

---

## 1. Executive Summary

An AI-powered Slack bot that enables natural language timesheet entry against a Salesforce dev sandbox. The sandbox uses a custom object model that mirrors Certinia PSA's structure (Project, Assignment, Timecard Header) so the agent is directly portable to a real PSA org later. Built with Claude Code using the Anthropic API as the AI backbone, a Slack Bolt app as the user interface, and the Salesforce REST API for reading assignments and writing Timecard Headers.

**Goal:** Replace manual PSA timecard entry with a conversational Slack DM workflow. Type your hours in plain English, the agent maps them to your assignments, confirms, and writes them to Salesforce.

**Environment:** Salesforce Developer sandbox with custom objects mimicking Certinia PSA. No managed package required.

### 1.1 Scope

| In Scope | Out of Scope |
|----------|-------------|
| Natural language time entry via Slack DM | Multi-user production deployment |
| Query active assignments from Certinia PSA | Timecard approval workflow automation |
| Create/update Timecard Headers with daily hours (M–F) | Expense entry or billing integration |
| Confirmation flow before writing to SF | Mobile app or web UI |
| Weekly summary and gap detection | Reporting or analytics dashboards |
| Single user (Herb) against sandbox org | Production org deployment |

### 1.2 Document Purpose

This spec is designed to be fed directly to Claude Code as the primary context for building the project. It contains everything needed: architecture decisions, data model, API contracts, file structure, environment setup, and security configuration. The CLAUDE.md file in the repo root will reference this document.

---

## 2. Architecture Overview

### 2.1 System Components

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Slack Bot | Slack Bolt SDK (Node.js) | Captures DM messages, sends confirmations and responses |
| Agent Orchestrator | Node.js + Anthropic SDK | Routes messages to Claude, manages tool execution loop, maintains conversation state |
| Claude AI | Anthropic API (claude-sonnet-4-20250514) | Parses natural language input, resolves project/assignment references, structures SF payloads |
| Salesforce Connector | jsforce + SF REST API | Authenticates via OAuth 2.0 JWT Bearer, executes SOQL queries and DML operations |
| Configuration | .env + dotenv | All secrets and config externalised, never committed to repo |

### 2.2 Data Flow

1. Herb sends a DM to the Slack bot (e.g. "8 hours PFD Monday, 8 hours PFD Tuesday")
2. Slack Bolt app receives the message event and forwards the text to the Agent Orchestrator
3. Agent Orchestrator calls Claude API with the message, conversation history, and available tools
4. Claude parses the input and calls the `query_assignments` tool to fetch active assignments from SF
5. Claude matches the natural language project references to assignment records using fuzzy matching
6. Claude calls the `preview_timecard` tool to generate a confirmation summary
7. Agent sends the confirmation card back to Slack with approve/reject buttons
8. On approval, Agent calls Claude which invokes the `save_timecard` tool
9. Salesforce connector creates/updates the `pse__Timecard_Header__c` record(s)
10. Success/failure message posted back to Slack DM

### 2.3 Architecture Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| AI Model | Claude Sonnet 4 (`claude-sonnet-4-20250514`) | Best balance of speed, cost, and tool-use capability for an agent loop |
| Agent Pattern | Tool-use loop (not chain/graph) | Simple request→tool→response pattern. Claude's native tool use handles this cleanly |
| Slack Interaction | DM + Interactive Messages | Private, no channel noise, supports Block Kit for confirmation cards |
| SF Auth | OAuth 2.0 JWT Bearer Flow | Server-to-server, no user interaction needed. Uses Connected App + certificate |
| Runtime | Node.js (single process) | Slack Bolt, Anthropic SDK, and jsforce all Node-native |
| State Management | In-memory (Map) | Single user POC. Conversation context stored per Slack thread |
| Hosting (POC) | Local machine (Socket Mode) | Simplest for dev. Socket Mode avoids needing ngrok |

---

## 3. Data Model — Custom PSA-Mirror Objects

Since we're using a dev sandbox without the Certinia managed package, we create custom objects that mirror the PSA structure. This makes the agent code directly portable to a real PSA org later (swap API names only).

### 3.0 PSA-to-Custom Mapping

| Certinia PSA Object | Custom Object | Notes |
|--------------------|--------------|----|
| `pse__Proj__c` | `Project__c` | Same structure, no namespace |
| `pse__Assignment__c` | `Assignment__c` | Same structure, no namespace |
| `pse__Timecard_Header__c` | `TimecardHeader__c` | Same daily hour fields |
| `Contact` (Resource) | `Resource__c` | Simplified — standalone object instead of Contact extension |

### 3.1 Object Definitions

#### 3.1.1 Project__c

| Field API Name | Label | Type | Required | Notes |
|---------------|-------|------|----------|-------|
| `Name` | Project Name | Text(80) | Yes | Standard Name field (auto) |
| `ProjectCode__c` | Project Code | Text(20) | Yes | Unique, External ID. Short code for matching (e.g. "PFD", "INT") |
| `Status__c` | Status | Picklist | Yes | Values: `Active`, `Planned`, `Completed`, `On Hold` |
| `StartDate__c` | Start Date | Date | No | Project start |
| `EndDate__c` | End Date | Date | No | Project end |
| `Description__c` | Description | Long Text Area(500) | No | Project description for agent context |

#### 3.1.2 Resource__c

| Field API Name | Label | Type | Required | Notes |
|---------------|-------|------|----------|-------|
| `Name` | Resource Name | Text(80) | Yes | Standard Name field (auto) |
| `SalesforceUser__c` | Salesforce User | Lookup(User) | No | Links resource to a Salesforce user |
| `Email__c` | Email | Email | No | Resource email |
| `IsActive__c` | Is Active | Checkbox | Yes | Default: true |

#### 3.1.3 Assignment__c

| Field API Name | Label | Type | Required | Notes |
|---------------|-------|------|----------|-------|
| `Name` | Assignment Name | Text(80) | Yes | Auto-populated or manual (e.g. "Herb - PFD Supplier Portal") |
| `Project__c` | Project | Master-Detail(Project__c) | Yes | The project this assignment belongs to |
| `Resource__c` | Resource | Lookup(Resource__c) | Yes | The person assigned |
| `Status__c` | Status | Picklist | Yes | Values: `Accepted`, `Proposed`, `Closed`, `Rejected` |
| `StartDate__c` | Start Date | Date | Yes | Assignment start |
| `EndDate__c` | End Date | Date | Yes | Assignment end |
| `PlannedHours__c` | Planned Hours | Number(6,2) | No | Budget hours for this assignment |

#### 3.1.4 TimecardHeader__c

| Field API Name | Label | Type | Required | Notes |
|---------------|-------|------|----------|-------|
| `Name` | Timecard Name | Auto Number | Yes | Auto: `TC-{0000}` |
| `Project__c` | Project | Lookup(Project__c) | Yes | Looked up from assignment |
| `Assignment__c` | Assignment | Lookup(Assignment__c) | Yes | The active assignment |
| `Resource__c` | Resource | Lookup(Resource__c) | Yes | The person logging time |
| `StartDate__c` | Week Start | Date | Yes | Monday of the target week (always a Monday) |
| `EndDate__c` | Week End | Date | Yes | Friday of the target week |
| `MondayHours__c` | Monday Hours | Number(4,2) | No | Hours for Monday (0–24) |
| `TuesdayHours__c` | Tuesday Hours | Number(4,2) | No | Hours for Tuesday |
| `WednesdayHours__c` | Wednesday Hours | Number(4,2) | No | Hours for Wednesday |
| `ThursdayHours__c` | Thursday Hours | Number(4,2) | No | Hours for Thursday |
| `FridayHours__c` | Friday Hours | Number(4,2) | No | Hours for Friday |
| `TotalHours__c` | Total Hours | Formula(Number) | — | `MondayHours__c + TuesdayHours__c + WednesdayHours__c + ThursdayHours__c + FridayHours__c` |
| `Status__c` | Status | Picklist | Yes | Values: `Saved`, `Submitted`, `Approved`, `Rejected`. Default: `Saved` |

### 3.2 Relationships (ERD)

```
Project__c (1) ──< Assignment__c (M) >── (1) Resource__c
                        |
                        | (1)
                        v
                   TimecardHeader__c (M)
                        |
                   also looks up to:
                   Project__c (denormalised)
                   Resource__c (denormalised)
```

Key: `Project__c` → `Assignment__c` is Master-Detail. All others are Lookups.

### 3.3 Seed Data Script

Create this data in the dev sandbox to test the agent. Can be loaded via Anonymous Apex, Data Loader, or the agent setup script.

```apex
// Create Resource
Resource__c herb = new Resource__c(
    Name = 'Herb',
    IsActive__c = true
);
insert herb;

// Create Projects
List<Project__c> projects = new List<Project__c>{
    new Project__c(Name = 'PFD Supplier Portal', ProjectCode__c = 'PFD', Status__c = 'Active',
                   StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                   Description__c = 'Supplier Portal SRM platform build'),
    new Project__c(Name = 'Internal - Monks', ProjectCode__c = 'INT', Status__c = 'Active',
                   StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                   Description__c = 'Internal meetings, admin, training'),
    new Project__c(Name = 'Pre-Sales Discovery', ProjectCode__c = 'PRESALES', Status__c = 'Active',
                   StartDate__c = Date.newInstance(2026, 3, 1), EndDate__c = Date.newInstance(2026, 9, 30),
                   Description__c = 'Pre-sales technical discovery and proposals')
};
insert projects;

// Create Assignments
List<Assignment__c> assignments = new List<Assignment__c>{
    new Assignment__c(Name = 'Herb - PFD Supplier Portal', Project__c = projects[0].Id,
                      Resource__c = herb.Id, Status__c = 'Accepted',
                      StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                      PlannedHours__c = 2000),
    new Assignment__c(Name = 'Herb - Internal', Project__c = projects[1].Id,
                      Resource__c = herb.Id, Status__c = 'Accepted',
                      StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                      PlannedHours__c = 500),
    new Assignment__c(Name = 'Herb - Pre-Sales', Project__c = projects[2].Id,
                      Resource__c = herb.Id, Status__c = 'Accepted',
                      StartDate__c = Date.newInstance(2026, 3, 1), EndDate__c = Date.newInstance(2026, 9, 30),
                      PlannedHours__c = 200)
};
insert assignments;

System.debug('Resource Id: ' + herb.Id);
System.debug('Assignments created: ' + assignments.size());
```

### 3.4 Salesforce Metadata Deployment

The custom objects should be deployed to the dev sandbox via SFDX/SF CLI. Include a `force-app/` directory in the repo:

```
force-app/
└── main/
    └── default/
        └── objects/
            ├── Project__c/
            │   ├── Project__c.object-meta.xml
            │   └── fields/
            ├── Resource__c/
            │   ├── Resource__c.object-meta.xml
            │   └── fields/
            ├── Assignment__c/
            │   ├── Assignment__c.object-meta.xml
            │   └── fields/
            └── TimecardHeader__c/
                ├── TimecardHeader__c.object-meta.xml
                └── fields/
```

Deploy with: `sf project deploy start --source-dir force-app/ --target-org dev-sandbox`

### 3.5 Key SOQL Queries

**Fetch Active Assignments for Resource:**
```sql
SELECT Id, Name, Project__r.Name, Project__r.ProjectCode__c,
       StartDate__c, EndDate__c, Status__c
FROM Assignment__c
WHERE Resource__c = :resourceId
  AND Status__c = 'Accepted'
  AND StartDate__c <= TODAY
  AND EndDate__c >= TODAY
```

**Check Existing Timecard for Week:**
```sql
SELECT Id, MondayHours__c, TuesdayHours__c,
       WednesdayHours__c, ThursdayHours__c, FridayHours__c,
       TotalHours__c, Status__c, Assignment__r.Name
FROM TimecardHeader__c
WHERE Resource__c = :resourceId
  AND StartDate__c = :weekStart
  AND Assignment__c = :assignmentId
```

**Fetch Resource by User:**
```sql
SELECT Id, Name FROM Resource__c
WHERE SalesforceUser__c = :userId
  AND IsActive__c = true
```

### 3.6 Field Name Mapping (for future PSA migration)

When migrating to a real Certinia PSA org, swap these API names:

| Custom (Dev Sandbox) | Certinia PSA | Notes |
|---------------------|-------------|-------|
| `Project__c` | `pse__Proj__c` | |
| `Project__c.ProjectCode__c` | `pse__Proj__c.pse__Project_ID__c` | |
| `Assignment__c` | `pse__Assignment__c` | |
| `Resource__c` | `Contact` (with `pse__Is_Resource__c = true`) | |
| `Resource__c.SalesforceUser__c` | `Contact.pse__Salesforce_User__c` | |
| `TimecardHeader__c` | `pse__Timecard_Header__c` | |
| `TimecardHeader__c.MondayHours__c` | `pse__Timecard_Header__c.pse__Monday_Hours__c` | Same pattern for all days |
| `TimecardHeader__c.Status__c` | `pse__Timecard_Header__c.pse__Status__c` | Same picklist values |

To make migration easier, centralise all field API names in `src/config/fieldMap.js` so they can be swapped in one place.

---

## 4. Claude Agent Design

### 4.1 System Prompt

Store in `src/prompts/system.md`. Key directives:

- You are a timesheet assistant for Herb. You help log hours to Salesforce (custom PSA-mirror objects).
- You have access to tools for querying assignments, previewing timecards, and creating timecards.
- **Always confirm before writing.** Show a summary table of project | day | hours before creating.
- Week runs Monday to Friday. If no day specified, ask which day(s).
- If a project reference is ambiguous, list the matching assignments and ask for clarification.
- Never create timecards for submitted or approved weeks without explicit override.
- If hours for a day exceed 24 or weekly total exceeds 60, flag it as unusual and confirm.
- Support natural time expressions: "all day" = 8h, "half day" = 4h, "morning" = 4h.

### 4.2 Tool Definitions

Register these with the Anthropic API via the `tools` parameter:

#### `query_assignments`
- **Purpose:** Fetch active assignments from SF for the current resource
- **Parameters:** None (resource Id from config)
- **Returns:** Array of `{id, name, projectName, projectCode, startDate, endDate}`

#### `preview_timecard`
- **Purpose:** Generate a confirmation summary of proposed entries
- **Parameters:** `entries: [{assignmentId, projectName, day, hours}]`
- **Returns:** Formatted summary string with totals per day and per project

#### `save_timecard`
- **Purpose:** Create or update Timecard Header(s) in Salesforce
- **Parameters:** `entries: [{assignmentId, projectId, resourceId, weekStart, monday, tuesday, wednesday, thursday, friday}]`
- **Returns:** Array of `{success, timecardId, error}`

### 4.3 Conversation Flow

The agent maintains conversation context per Slack thread. The orchestrator tracks:
- Message history (for Claude context window)
- Pending entries awaiting confirmation
- Last queried assignments (cached for 5 min to reduce API calls)

**Happy path:**
1. User: "8h PFD Monday and Tuesday, 4h internal Wednesday"
2. Agent: [calls `query_assignments`] → finds matching assignments
3. Agent: [calls `preview_timecard`] → generates summary
4. Agent: Posts confirmation card with Approve / Edit / Cancel buttons
5. User: Taps Approve
6. Agent: [calls `save_timecard`] → creates records in SF
7. Agent: "Done! Created 2 timecards for week of 28 Apr."

**Edge cases:**
- **Ambiguous project:** "Which project? I found: 1) PFD Supplier Portal 2) PFD Internal"
- **Existing timecard:** "You already have 8h on PFD for Monday. Add to it or replace?"
- **Invalid hours:** "That's 28 hours on Monday — are you sure?"
- **No active assignments:** "I can't find any active assignments for you. Check with your RM."
- **Submitted week:** "That week is already submitted. You'll need to recall it in PSA first."

---

## 5. Security Design

### 5.1 Salesforce Connected App

| Setting | Value | SBS Reference |
|---------|-------|--------------|
| Auth Flow | OAuth 2.0 JWT Bearer (server-to-server) | SBS-OAUTH-001 |
| Connected App Install | Installed via Setup, not user-authorised | SBS-OAUTH-002 |
| OAuth Scopes | `api`, `refresh_token` (minimum required) | Least privilege |
| Certificate | Self-signed X.509, private key in .env (never committed) | SBS-INT-003 |
| IP Restrictions | Relax IP restrictions for sandbox only | SBS-AUTH-003 |
| Permission Set | Dedicated PS with custom object CRUD (TimecardHeader, Assignment, Project, Resource) | SBS-ACS-001 |

### 5.2 Slack Security

| Setting | Value |
|---------|-------|
| Workspace | Personal free workspace (not enterprise) |
| Signing Secret | Verified on every incoming request |
| Bot Token Scope | `chat:write`, `im:history`, `im:read`, `im:write` |
| Socket Mode | Enabled (avoids public URL) |
| Token Storage | `.env` file, gitignored |

### 5.3 API Key Management

| Secret | Storage | Rotation |
|--------|---------|----------|
| `ANTHROPIC_API_KEY` | .env (gitignored) | Rotate if exposed |
| `SLACK_BOT_TOKEN` | .env (gitignored) | Regenerate via Slack App settings |
| `SLACK_SIGNING_SECRET` | .env (gitignored) | Regenerate via Slack App settings |
| `SLACK_APP_TOKEN` | .env (gitignored) | For Socket Mode |
| `SF_PRIVATE_KEY_PATH` | .env pointing to local .pem (gitignored) | Self-signed cert |
| `SF_CLIENT_ID` | .env (gitignored) | Connected App Consumer Key |
| `SF_LOGIN_URL` | .env (gitignored) | `https://test.salesforce.com` |
| `SF_USERNAME` | .env (gitignored) | Sandbox username |

### 5.4 Security Checklist

- [x] No secrets in code or git history — all in .env, .gitignore enforced
- [x] Slack request signature verification on every event
- [x] JWT Bearer flow — no password stored, cert-based auth
- [x] Minimum OAuth scopes on both Slack and Salesforce side
- [x] Connected App formally installed, not user-authorised (SBS-OAUTH-001)
- [x] No Modify All Data or View All Data on the user's PS
- [x] All API calls respect sharing rules (user context via JWT)
- [x] Sandbox only — no production credentials

---

## 6. Repository Structure

### 6.1 Git Setup

```bash
mkdir slack-timesheet-agent
cd slack-timesheet-agent
git init
npm init -y
```

### 6.2 Directory Structure

```
slack-timesheet-agent/
├── CLAUDE.md                    # Claude Code context file
├── README.md                    # Setup instructions
├── sfdx-project.json            # SFDX project config
├── .env.example                 # Template for env vars (committed)
├── .env                         # Actual secrets (gitignored)
├── .gitignore
├── package.json
├── force-app/                   # Salesforce metadata (custom objects)
│   └── main/
│       └── default/
│           └── objects/
│               ├── Project__c/
│               ├── Resource__c/
│               ├── Assignment__c/
│               └── TimecardHeader__c/
├── scripts/
│   └── seed-data.apex           # Anonymous Apex to create test data
├── src/
│   ├── index.js                 # Entry point — Slack Bolt app init
│   ├── config/
│   │   └── fieldMap.js          # SF field API name mapping (swap for PSA migration)
│   ├── agent/
│   │   ├── orchestrator.js      # Claude API call loop + tool dispatch
│   │   ├── tools.js             # Tool definitions (for Claude API)
│   │   └── handlers.js          # Tool implementation functions
│   ├── salesforce/
│   │   ├── auth.js              # JWT Bearer auth + token management
│   │   ├── queries.js           # SOQL query builders (uses fieldMap)
│   │   └── timecards.js         # Timecard CRUD operations
│   ├── slack/
│   │   ├── events.js            # Message event handlers
│   │   ├── actions.js           # Button/interactive handlers
│   │   └── blocks.js            # Block Kit message builders
│   ├── prompts/
│   │   └── system.md            # Claude system prompt
│   └── utils/
│       ├── dateHelpers.js       # Week start/end calculators
│       └── logger.js            # Structured console logging
├── test/
│   ├── agent.test.js            # Agent orchestrator tests
│   ├── salesforce.test.js       # SF connector tests (mocked)
│   └── dateHelpers.test.js      # Date utility tests
└── docs/
    └── SPEC.md                  # This spec
```

### 6.3 .gitignore

```
node_modules/
.env
*.pem
*.key
.DS_Store
dist/
.sfdx/
.sf/
```

### 6.4 .env.example

```bash
# Slack
SLACK_BOT_TOKEN=xoxb-your-token
SLACK_SIGNING_SECRET=your-signing-secret
SLACK_APP_TOKEN=xapp-your-app-token

# Anthropic
ANTHROPIC_API_KEY=sk-ant-your-key

# Salesforce (JWT Bearer)
SF_LOGIN_URL=https://test.salesforce.com
SF_CLIENT_ID=your-connected-app-consumer-key
SF_USERNAME=herb@monks.sandbox
SF_PRIVATE_KEY_PATH=./certs/server.key
SF_RESOURCE_ID=a00XXXXXXXXXXXX
# ^ This is the Resource__c record Id (run seed-data.apex first, then grab the Id)
```

### 6.5 CLAUDE.md

Place in repo root. Contents:

```markdown
# Slack Timesheet Agent

## Project
Slack bot for natural language timesheet entry to Salesforce (custom PSA-mirror objects).
Portable to Certinia PSA — swap field names in src/config/fieldMap.js.

## Tech Stack
Node.js, Slack Bolt, Anthropic SDK, jsforce, SF CLI (for metadata deploys)

## Architecture
Single-process Node app. Agent pattern with Claude tool-use loop.
- Entry: src/index.js
- Agent brain: src/agent/orchestrator.js
- SF connection: src/salesforce/auth.js
- Field name mapping: src/config/fieldMap.js

## Custom Objects (dev sandbox)
- Project__c — projects with ProjectCode__c for fuzzy matching
- Resource__c — simplified resource (standalone, not Contact)
- Assignment__c — links Resource to Project (Master-Detail to Project)
- TimecardHeader__c — weekly timecard with daily hour fields (M–F)
- Metadata in: force-app/main/default/objects/
- Seed data in: scripts/seed-data.apex

## Naming
- Files/variables: camelCase
- Classes: PascalCase
- SF custom fields: PascalCase (no underscores between words)

## Testing
Jest. Mock SF calls. Real Anthropic calls against test prompts.

## Critical Rules
- All config in .env, never hardcode secrets
- All SF field API names go through src/config/fieldMap.js (never hardcoded in queries)
- ALWAYS confirm with user before writing to Salesforce
- NEVER set Status__c to Submitted — only Saved
- Full spec: docs/SPEC.md
```

---

## 7. Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `@slack/bolt` | ^3.x | Slack app framework (events, actions, Socket Mode) |
| `@anthropic-ai/sdk` | ^0.x (latest) | Claude API client with tool-use support |
| `jsforce` | ^2.x | Salesforce REST API client with JWT auth |
| `dotenv` | ^16.x | Environment variable loading |
| `date-fns` | ^3.x | Date manipulation (week start/end, formatting) |
| `jest` | ^29.x (devDep) | Testing framework |

```bash
npm install @slack/bolt @anthropic-ai/sdk jsforce dotenv date-fns
npm install --save-dev jest
```

---

## 8. Environment Setup Guide

### 8.1 Slack App Setup

1. Go to api.slack.com/apps → Create New App → From Scratch
2. Name: **Timesheet Agent**. Workspace: your free workspace
3. Socket Mode → Enable. Generate App-Level Token (xapp-) with `connections:write` scope
4. Event Subscriptions → Enable Events → Subscribe to `message.im`
5. OAuth & Permissions → Bot Token Scopes: `chat:write`, `im:history`, `im:read`, `im:write`
6. Interactivity & Shortcuts → Enable (required for button actions)
7. Install to workspace. Copy Bot User OAuth Token (xoxb-)
8. Copy Signing Secret from Basic Information
9. Save all three tokens to `.env`

### 8.2 Salesforce Connected App Setup

**Generate certificate:**
```bash
mkdir certs && cd certs
openssl req -x509 -sha256 -nodes -days 365 -newkey rsa:2048 \
  -keyout server.key -out server.crt \
  -subj "/CN=SlackTimesheetAgent"
```

**Create Connected App in Salesforce Setup:**
1. Setup → App Manager → New Connected App
2. Name: Slack Timesheet Agent
3. Enable OAuth Settings
4. Callback URL: `https://login.salesforce.com/services/oauth2/callback`
5. Use Digital Signatures: upload `server.crt`
6. OAuth Scopes: `api`, `refresh_token`
7. Save → Manage → Edit Policies:
   - Permitted Users: Admin approved users are pre-authorized
   - IP Relaxation: Relax IP restrictions (sandbox only)
8. Assign your sandbox user to the Connected App via a Permission Set

**Pre-authorize (one-time):**
```
https://test.salesforce.com/services/oauth2/authorize?
  response_type=code&client_id=YOUR_CLIENT_ID&
  redirect_uri=https://login.salesforce.com/services/oauth2/callback
```

### 8.3 Deploy Custom Objects and Seed Data

**Deploy metadata:**
```bash
sf project deploy start --source-dir force-app/ --target-org dev-sandbox
```

**Run seed data script:**
```bash
sf apex run --file scripts/seed-data.apex --target-org dev-sandbox
```

**Grab the Resource Id from the debug log output and set `SF_RESOURCE_ID` in `.env`.**

---

## 9. Phased Build Plan

| Phase | Deliverable | Acceptance Criteria | Est. Effort |
|-------|------------|-------------------|-------------|
| **Phase 0: SF Setup** | Custom objects deployed, seed data loaded, Connected App configured | Query Assignment__c in Workbench and see seed records | 1–2 hours |
| **Phase 1: Scaffold** | Slack bot responds to DMs, Claude parses intent, no SF yet | Send "hi" in DM, get Claude response | 2–3 hours |
| **Phase 2: Read SF** | Agent queries assignments from Salesforce | Ask "what are my projects?" and see live assignment list | 2–3 hours |
| **Phase 3: Write SF** | Agent creates TimecardHeader__c records with daily hours | Say "8h PFD Monday", approve, verify record in SF | 3–4 hours |
| **Phase 4: Confirm Flow** | Interactive approval with Block Kit buttons | Confirmation card with Approve/Cancel | 2–3 hours |
| **Phase 5: Polish** | Weekly summary, duplicate detection, error handling | "Show my week" returns timecard summary | 3–4 hours |

### Phase 0 — SF Setup (build order)
1. Create SFDX project structure (`sfdx-project.json`, `force-app/`)
2. Define `Project__c`, `Resource__c`, `Assignment__c`, `TimecardHeader__c` metadata XML
3. Deploy to dev sandbox: `sf project deploy start --source-dir force-app/`
4. Run `scripts/seed-data.apex` to create test projects, resource, and assignments
5. Create Connected App with JWT Bearer (see 8.2)
6. Verify: query `Assignment__c` in Workbench, see 3 records for Herb
7. Save `SF_RESOURCE_ID` to `.env`

### Phase 1 — Scaffold (build order)
1. Create repo, install deps, set up `.env`
2. Create `src/index.js` with Slack Bolt app in Socket Mode
3. Wire up `message.im` event handler → logs message text
4. Create `src/agent/orchestrator.js` — calls Anthropic API with the message
5. Create `src/prompts/system.md` with the agent persona
6. Wire orchestrator response back to Slack as a reply
7. Test: DM the bot, get an AI response

### Phase 2 — Read SF (build order)
1. Create `src/salesforce/auth.js` with JWT Bearer flow using jsforce
2. Create `src/salesforce/queries.js` with SOQL query builders
3. Create `src/agent/tools.js` with `query_assignments` tool definition
4. Create `src/agent/handlers.js` with the tool implementation
5. Register tools in the orchestrator's Claude API call
6. Implement the tool dispatch loop (Claude returns `tool_use` → execute → return result)
7. Test: Ask "what projects am I on?" and see live SF data

### Phase 3 — Write SF (build order)
1. Create `src/salesforce/timecards.js` with create/update functions
2. Add `save_timecard` tool definition and handler
3. Add `preview_timecard` tool for generating confirmation text
4. Add duplicate detection — check for existing timecard before creating
5. Add upsert logic — update existing timecard if one exists for that assignment + week
6. Test: Say "8h PFD Monday", verify `TimecardHeader__c` created in SF

---

## 10. Testing Strategy

| Layer | Approach | Tools |
|-------|----------|-------|
| Unit Tests | Test date helpers, SOQL builders, tool handlers with mocked SF responses | Jest + manual mocks |
| Integration Tests | Test full agent loop with real Claude API, mocked SF | Jest + Anthropic SDK |
| E2E / Manual | DM the bot, verify timecard in SF, check edge cases | Slack + SF Developer Console |

**Key test scenarios:**
- Happy path: single project, single day, valid hours
- Multi-project: hours split across 2+ assignments in one message
- Full week: "8h PFD every day this week"
- Duplicate: entry already exists for that assignment + week
- Ambiguous project: partial name matches multiple assignments
- Invalid hours: > 24 per day, > 60 per week, negative
- No assignments: resource has no active assignments
- Already submitted: timecard for that week already in Submitted status

---

## 11. Future Enhancements (Post-POC)

- Weekly reminder: scheduled message on Friday if total hours < 40
- Submit for approval: "submit my week" triggers status change to Submitted
- Multi-user support: map Slack users to SF resources dynamically
- Persistent state: Redis or SQLite for conversation context
- Cloud hosting: deploy to Railway, Render, or AWS Lambda
- Teams integration: swap Slack Bolt for Bot Framework SDK
- Voice entry: Slack audio messages → Whisper transcription → agent
