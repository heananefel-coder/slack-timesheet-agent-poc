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
