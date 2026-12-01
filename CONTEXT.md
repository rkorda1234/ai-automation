# Marketingverse AI Automation — Project Context

> Last updated: 2026-12-01  
> Purpose: Handoff document so a new Claude session can continue development without losing context.

---

## Project Overview

**What it is:** A lead qualification and AI proposal generator for Marketingverse  
**Live URL:** https://proposal.the-marketingverse.com  
**GitHub repo:** `rkorda1234/ai-automation`  
**Vercel project:** `ai-automation` (team: personal account)  
**Git branch for development:** `claude/magical-mccarthy-uOoW5` (push here, NOT main — but as of this session, all work was merged to main and that branch was up to date)

---

## What Was Built (n8n Migration)

The entire n8n automation stack was migrated to Vercel serverless functions. **n8n can be cancelled** — nothing relies on it any more.

Replaced n8n nodes:
- Create/update GHL contact → `api/save-lead.js`
- Add GHL tags → `api/save-lead.js`
- Create GHL opportunity → `api/save-lead.js`
- Slack notification → `api/save-lead.js`
- Call Claude AI → `api/generate-proposal.js`
- Save proposal to Supabase → `api/generate-proposal.js`

---

## Full User Flow

```
User fills form at proposal.the-marketingverse.com
  ↓
app.js → POST /api/save-lead  (submissionType: 'form_submit')
  ↓
save-lead.js:
  1. INSERT lead row in Supabase `leads` table
  2. Search GHL for existing contact by email
     - Found: POST /contacts/{id}/tags  → adds ['mverse-ai','form_submit'] without replacing
     - Not found: POST /contacts/ → creates new contact with those tags
  3. POST /opportunities/ → creates GHL opportunity in pipeline
  4. POST proposal row in Supabase `proposals` table (status: 'generating')
  5. Server-to-server fetch → /api/generate-proposal (fire-and-forget)
  6. POST Slack webhook (lead notification)
  7. Returns { id: leadId } to browser
  ↓
app.js:
  - Stores leadId in state
  - Shows proposal-building banner with link to /proposal.html?id={leadId}
  - Browser also fires /api/generate-proposal as backup (layer 2)
  ↓
User clicks link → proposal.html?id={leadId}
  ↓
proposal.js:
  - Reads Supabase proposals row
  - If status='generating': shows generating UI, starts polling every 6s,
    AND self-triggers /api/generate-proposal (layer 3 — most reliable since page stays open)
  - If status='ready': renders full proposal from proposal_json
  - If status='error': shows error UI
  ↓
generate-proposal.js:
  - Checks for existing 'ready' proposal (idempotent)
  - Fetches lead data from Supabase
  - Calls Claude claude-sonnet-4-6 with detailed prompt
  - Parses JSON from response
  - PATCHes proposal row: status='ready', proposal_json={...}
```

---

## Repository Structure

```
/
├── index.html          # Main wizard/diagnostic form
├── app.js              # Form logic, state machine, calls /api/save-lead
├── styles.css          # All styles
├── proposal.html       # Proposal display page (static shell)
├── proposal.js         # Proposal page logic (polls Supabase, renders proposal)
├── vercel.json         # Vercel config: maxDuration 300s, UUID path rewrite
├── CONTEXT.md          # This file
└── api/
    ├── save-lead.js          # Lead save + GHL + Slack (ES module)
    └── generate-proposal.js  # Claude AI proposal generation (ES module)
```

---

## Vercel Environment Variables

All set in the **ai-automation** Vercel project (not any other project):

| Variable | Description |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key — bypasses RLS; used server-side only |
| `SUPABASE_ANON_KEY` | Anon key — used in proposal.js browser polling |
| `ANTHROPIC_API_KEY` | Workspace-scoped key preferred (no extra header needed) |
| `ANTHROPIC_WORKSPACE_ID` | Optional. Only needed for org-level keys |
| `GHL_API_KEY` | GoHighLevel Bearer token (value only, no "Bearer" prefix) |
| `GHL_LOCATION_ID` | GHL location ID (default: `CFAAUO2gnPooyim4LdoM`) |
| `GHL_PIPELINE_ID` | GHL pipeline ID (e.g. `ULk6uxOi3hx8pbsDMZTV`) |
| `GHL_STAGE_ID` | GHL stage ID for "New Lead" first stage |
| `GHL_ASSIGNED_TO` | GHL user ID to assign contacts/opps to (default: `SFwaytDY2HvU0FfEs8LN`) |
| `SLACK_WEBHOOK_URL` | Incoming webhook URL for lead notifications |
| `VERCEL_URL` | Auto-set by Vercel; used in save-lead for server-to-server trigger |

---

## Supabase

**Project URL:** `https://jusytlefuvoyvprwgxph.supabase.co`

### `leads` table columns used:
`id`, `company_name`, `industry`, `company_size`, `goals` (array), `roles` (array), `tasks` (array), `software_used` (array), `bottleneck`, `security_constraints`, `contact_name`, `contact_email`, `contact_phone`, `implementation_timeline`, `selected_workflows` (array), `delivery_timeline`, `monthly_total`, `setup_total`, `first_month_total`, `submission_type`

### `proposals` table columns used:
`id`, `lead_id` (FK → leads.id), `status` (`'generating'` | `'ready'` | `'error'`), `proposal_json` (JSONB), `created_at`

---

## GoHighLevel (GHL) API

**Base URL:** `https://services.leadconnectorhq.com`  
**Auth header:** `Authorization: Bearer {GHL_API_KEY}`  
**Version header:** `Version: 2021-07-28`

Key endpoints:
- `GET /contacts/?query={email}&locationId={id}` — search by email
- `POST /contacts/` — create contact (returns `contact.id` on success, `meta.contactId` on duplicate 400)
- `POST /contacts/{id}/tags` — ADD tags without replacing existing ones
- `PUT /contacts/{id}` — AVOID: replaces ALL tags
- `POST /opportunities/` — create opportunity

---

## Claude API

**Model used:** `claude-sonnet-4-6`  
**Endpoint:** `POST https://api.anthropic.com/v1/messages`  
**Headers:** `x-api-key`, `anthropic-version: 2023-06-01`, optional `anthropic-workspace-id`

If you get error `"This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header"`:
- Either set `ANTHROPIC_WORKSPACE_ID` env var in Vercel, OR
- Create a workspace-scoped API key in Anthropic console (recommended — cleaner)

---

## vercel.json

```json
{
  "functions": {
    "api/generate-proposal.js": { "maxDuration": 300 }
  },
  "rewrites": [
    {
      "source": "/:uuid([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})",
      "destination": "/proposal.html"
    }
  ]
}
```

The `maxDuration: 300` requires Vercel Pro plan.  
The rewrite allows `https://proposal.the-marketingverse.com/{uuid}` → serves `proposal.html` with `proposal.js` extracting the UUID from the path.

---

## Proposal JSON Schema

Claude is prompted to return this exact JSON structure:

```json
{
  "readinessScore": 1-10,
  "readinessDiagnosis": "string",
  "executiveSummary": "string",
  "painPoints": [{ "title", "description", "urgency": "high|medium|low" }],
  "recommendations": [{
    "key": "responder|enrichment|invoicing|meetings|seo|chatbot",
    "name", "tagline", "description", "whyThisMatters",
    "toolsUsed", "timeSavedPerWeek", "monthlyCost", "monthlyValue",
    "roi", "paybackDays", "complexity": "easy|medium|advanced",
    "implementationWeek": 1-4, "quickWin": boolean
  }],
  "totalTimeSavedPerWeek", "totalMonthlyValue", "totalROI", "paybackPeriodDays",
  "industryBenchmark",
  "beforeAfter": { "before": "string", "after": "string" },
  "implementationRoadmap": [{ "week", "name", "description" }],
  "riskLevel": "low|medium|high",
  "riskReversal": "string"
}
```

## Workflow Map (prices in USD/mo)

| Key | Product Name | Price |
|---|---|---|
| responder | 24/7 Smart Email Assistant | $299 |
| enrichment | Lead Scout & Automated Outreach | $399 |
| invoicing | Automated Bookkeeper & Receipt Reader | $199 |
| meetings | Meeting Secretary & Auto-Tasker | $149 |
| seo | AI Product Writer & Social Copywriter | $249 |
| chatbot | 24/7 Smart Web Assistant | $449 |

---

## Known Bugs Fixed in This Session

1. **Duplicate `id="proposal-building-banner"`** — wizard step had a hidden copy; `getElementById` found it first. Fixed: removed duplicate from wizard, kept only the one in `#recommendations-container`.
2. **GHL tags being replaced** — `PUT /contacts/{id}` replaces all tags. Fixed: now uses `POST /contacts/{id}/tags` for existing contacts.
3. **GHL duplicate contact** — `POST /contacts/` returns HTTP 400 with `meta.contactId` for existing email. Fixed: `ghlContactId = createData.contact?.id || createData.meta?.contactId || null`.
4. **Anthropic org-level key** — requires `anthropic-workspace-id` header. Fixed: code checks for `ANTHROPIC_WORKSPACE_ID` env var and adds header if present.
5. **Step tracker bar cutting through label chips** — labels at `top: -12px` overlapped 3px bar on gradient background. Fixed: moved to `bottom: calc(100% + 10px)` so labels float above bar.
6. **Missing env vars in Vercel** — keys were added to wrong Vercel project. User corrected this.

---

## Proposal Page Features

- **Booking CTA:** `https://api.leadconnectorhq.com/widget/bookings/marketingverse-demo`
- **GHL chat widget:** `data-widget-id="6a6b67977ae3f00a81b55974"`
- **Software chips available:** Google Workspace, Slack, HubSpot, Salesforce, QuickBooks, Xero, Calendly, Zapier, Gmail, Outlook, Stripe, Square, Shopify, WooCommerce, Notion, Trello, Asana, Monday.com, Typeform, Mailchimp, ActiveCampaign, Zoho Books, FollowUp Boss, Claude AI, ChatGPT, Freshdesk, ClickUp, Other

---

## What's Working (as of this session)

- Form submission → Supabase lead insert ✅
- GHL contact create/upsert with tags ✅
- GHL opportunity creation ✅
- Slack lead notification ✅
- Proposal generation with Claude ✅
- Proposal banner shown to user after form submit ✅
- Proposal page polling and rendering ✅
- UUID path routing ✅
- Three-layer proposal trigger (browser → server-to-server → self-trigger) ✅

## Potential Next Steps

- Add email notification to lead when proposal is ready (Resend was integrated then removed — user said not needed; can be added back easily)
- Track "strategy call booked" back to GHL opportunity stage update
- Add more automation workflow types
- Build out proposal page rendering for all JSON fields (some may not be fully rendered yet)
