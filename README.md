# Lead Generation & Outreach CRM

Map-based business discovery (Google Places API New), duplicate-safe lead management, and compliant Email (Gmail API / SMTP) and WhatsApp Cloud API outreach. Campaigns run in a Redis + BullMQ background worker, and every touchpoint is logged on the lead's timeline.

**Stack:** Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind v4 · shadcn/ui (Base UI) · React Hook Form + Zod · TanStack Query + Table · MongoDB/Mongoose · Redis/BullMQ · ExcelJS · Leaflet

## Quick start

```bash
cp .env.example .env.local        # fill in secrets (see below)
docker compose up -d              # MongoDB + Redis
npm install
npm run seed                      # creates the Super Admin + a starter template (and migrates old data)
npm run dev                       # web app on http://localhost:3000
npm run worker:dev                # background worker (separate terminal), required for sending
```

Generate secrets with `openssl rand -base64 48` (JWT_SECRET) and `openssl rand -base64 32` (ENCRYPTION_KEY).

Production: `npm run build && npm start`, and run `npm run worker` as a separate long-lived process (systemd, PM2, a container, etc.). Serve the app behind HTTPS only.

## Integrations

| Integration | Setup |
|---|---|
| **Google Places API (New)** | Enable "Places API (New)" in Google Cloud, create a server key restricted to that API, and set `GOOGLE_PLACES_API_KEY`. The key never reaches the browser: search, autocomplete and photos are all proxied. |
| **Gmail (OAuth 2.0)** | Create an OAuth client (Web). Authorized redirect URI: `${APP_URL}/api/email-accounts/gmail/callback`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Scope: `gmail.send`. Optional reply detection (`GMAIL_REPLY_TRACKING=true`) adds `gmail.metadata`, a restricted scope that requires Google verification. |
| **Custom domain email** | Email → "Custom domain (SMTP)". Works with Workspace, Microsoft 365, Zoho, SES, SendGrid and Mailgun. The connection is tested before saving. |
| **WhatsApp Cloud API** | WhatsApp → "Add number" (phone number ID, WABA ID, permanent system-user token). In your Meta app, set the webhook URL to `${APP_URL}/api/webhooks/whatsapp` with `WHATSAPP_VERIFY_TOKEN`, subscribe to `messages`, and set `WHATSAPP_APP_SECRET` (used to verify signatures). Then "Sync templates". |
| **Email delivery events** *(optional)* | `POST /api/webhooks/email` takes normalised `delivered/bounced/complained/opened/replied` events, signed with `X-Signature: sha256=HMAC(body, EMAIL_WEBHOOK_SECRET)`. |

Settings → Integrations shows which of these are configured, plus the URLs to register.

### Keys & Credentials

The keys above (Places API key, Google OAuth client, WhatsApp webhook secrets, email webhook secret) are managed in the app under **Keys & Credentials**. They're stored AES-256-GCM encrypted, shown only masked, and take effect immediately with no restart. The `.env` variables still work as a fallback.

- **Super Admin keys** apply platform-wide. Webhook secrets can only be set by the Super Admin.
- **Per-user key access**, set by the Super Admin on Add user or the user's page:
  - *Super Admin's keys* (default): the Super Admin's key is used, then `.env`, then the user's own key. If both have pasted a key, the Super Admin's wins. The user can send from the Super Admin's email and WhatsApp senders and their own.
  - *Their own keys*: only the user's own keys and senders are used. A service stays unavailable until they set it up.
- Users can add their own email senders and WhatsApp numbers. They can edit or remove only those.
- A Gmail account stores the OAuth client that connected it, so token refresh keeps working if keys change later. Users with their own OAuth client must register the same redirect URI.

## How it works

**Lead Search → CRM.** Search results are cached server-side (Redis, 2h) under a `searchId`. "Add to CRM" sends only `searchId + placeIds`, so business data always comes from Google, never from the client. Text Search only *biases* towards a circle, so results outside the chosen radius are filtered out.

**De-duplication.** Each business is keyed by `googlePlaceId`, `normalizedPhone` (E.164), `normalizedEmail` and `websiteDomain`, each with a partial unique index. Imports drop duplicates within the batch first, then merge into any existing record matching any key. Missing fields are filled in and Google data is refreshed. Shared domains such as facebook.com and linktr.ee are never used as keys. Each business has exactly one lead (unique `lead.business`).

**Campaign engine.** One BullMQ "tick" job per campaign sends the next message (or batch), then schedules the next tick `intervalSeconds` later. Ticks carry a job id that must match `campaign.nextJobId`, which makes pause, resume and stop race-free. Before each send, the engine re-checks do-not-contact status, email unsubscribes and WhatsApp opt-outs. Per-account daily caps stay within provider limits: when a cap is hit, the campaign waits until the next UTC day. Transient provider errors are retried up to 3 times, and "Retry failed" re-queues failures. A maintenance job recovers messages left in progress by a crashed worker.

**Compliance built in.** Every email gets an unsubscribe link plus `List-Unsubscribe` and one-click (RFC 8058) headers. WhatsApp campaigns require Meta-approved templates, free text is only allowed inside the 24-hour window, and replying "STOP" opts the contact out. Intervals are for pacing, not for getting around provider limits.

**Tracking honesty.** WhatsApp sent/delivered/read/failed and replies come from webhooks. Email "sent" means the provider accepted the message. "Delivered" needs the email webhook. Opens use a pixel and are approximate.

## WhatsApp Inbox and employee numbers

One Meta app and WhatsApp Business Account per company, with many phone numbers. No Meta app per employee.

- **Numbers → employees.** WhatsApp Settings → each company number has an *Assigned* picker (admins). The employee
  gets access to it, it's their default sender, and new chats from unknown customers on that number go to them.
- **Chats.** Every inbound message (text, image, video, audio, document, sticker, location, contacts, buttons,
  reactions) is stored in a chat for that customer on that number (`conversations` + `messages` collections).
  Campaign and direct sends are mirrored in, so replies thread with them. Media stays at Meta and is streamed
  through `/api/whatsapp/media/:id` after a permission check. The token never reaches the browser.
- **Who owns a chat.** It belongs to the lead's owner, or the number's employee, or nobody ("Unassigned").
  Employees see their own chats and unassigned chats on numbers they can use. Replying claims an unassigned chat.
  Company Admins see and reassign all of their company's chats.
- **No wrong-number replies.** A chat stays on the number it started on, and every reply goes out from that number.
  Direct sends to a lead that already has a chat are refused from any other number.
- **Rules.** Free text and attachments only inside the 24-hour window, approved templates outside it (counted
  against the number's daily cap). STOP opts out company-wide, START opts back in. Customer-initiated messages
  are recorded as consent. Consent can also be recorded on the lead (source: form, verbal, import, other).
- **Inbox UI.** Folders (All, Unread, Mine, Unassigned, Archived), search by name/number (optionally message text),
  filters (employee, number, lead status, date), delivery ticks, quoted replies, emoji, attachments, templates,
  internal notes (staff only), archive and assign.
- **Real time.** The webhook, web app and worker publish small events on Redis. `/api/events` streams them to
  the browser as Server-Sent Events, which then re-fetch through the normal, permission-checked APIs. Behind nginx,
  the response sets `X-Accel-Buffering: no`. Lists also poll slowly as a fallback.

## Lead assignment

Admins assign leads from the Leads list (bulk *Assign*) or a lead's page (*Reassign*): to one employee, or
**round-robin** across several (the rotation continues from the last batch, per company). The lead's timeline,
follow-ups (open ones move to the new owner), messages, email replies and WhatsApp chats move with it. The
employee gets a notification. A lead is skipped if the employee already has a lead for the same business.

Statuses: New, Contacted, Interested, Follow-up, Meeting scheduled, Converted, Not interested, Invalid, Do not contact.
Template variables include `{{name}}`, `{{company}}`, `{{city}}` and `{{employee_name}}` (the lead owner).

## Email Inbox (Gmail-style)

- **Layout:** like Gmail: a full-width list (sender, subject - preview, time; unread in bold, lead replies tagged *Lead*), and an email opens full width with a back arrow. The mailbox you are signed in as is at the top right.
- **Which mail comes in:** each mailbox is set under **Email → Inbox shows**: *All mail* (the default: everything in the mailbox's inbox, read from the last 14 days on) or *Lead replies only*. Lead replies are seen by the lead's owner and their Company Admin; any other mail by everyone who can use that mailbox (its access setting). Answering such an email adds the sender as a lead and links the conversation.
- **Folders:** Inbox, Starred, Drafts, Sent (everything emailed to your leads, campaigns included) and Trash. Search, unread filter, per-mailbox filter, and bulk select (mark read / unread, star, delete, restore, delete forever, discard drafts).
- **Compose:** a docked "New message" window (minimise / full screen) with From, To / Cc / Bcc (with suggestions from your leads), subject, templates and attachments (up to 10 files, 8 MB in total; program and script files are blocked). It opens with a simple editor (bold, italic, underline, lists, links); switch to the full *Visual editor*, *HTML* or *Preview* for a designed email. Picking a template opens the visual editor. Each To address is matched to a lead or added as one, so replies come back to the Inbox.
- **Drafts:** what you write is saved a moment after you stop typing ("Draft saved"). ✕ closes the window and keeps the draft; the bin discards it. Drafts are personal and don't keep attachments.
- **Reply, Reply all, Forward** inside the conversation. Replies go out from the mailbox the conversation is on, in the same thread (`In-Reply-To` / `References`, and the Gmail thread id); the original is quoted below. Reply all copies everyone on the original except your own mailbox.
- **Safety:** unsubscribed and do-not-contact addresses are refused; HTML is sanitised; received mail is shown in a sandboxed frame; sending counts against the mailbox's daily limit.
- **Delete** moves the email to Trash (and to the mailbox's Trash). Restore brings it back (Gmail mailboxes also restore it in Gmail). Delete forever removes the content; a trace is kept so the next mailbox check doesn't bring it back. Removing mail from Sent hides it there only; the lead's history keeps it.

## Templates and manual messages

- **Team vs personal templates.** Templates a Company Admin creates are team templates (everyone in the company can use them). An employee with the *templates* feature creates personal templates: only they and their Company Admin see them. The admin can share a personal template with the team (share button on the card) or take it back.
- **Email editor.** The template editor and the compose dialogs have three tabs: *Visual* (WYSIWYG: formatting, colours, links, images, buttons, variables), *HTML* (paste or upload a `.html` file, with a live preview) and *Preview* (desktop / mobile, with sample variables). Saved HTML is sanitised on the server (scripts, iframes, event handlers and `javascript:` links are removed).
- **New message.** Company Admins and employees with the email / WhatsApp feature can send to a typed-in email address or phone number (Leads, Email and WhatsApp Inbox pages). The recipient is matched to an existing lead or added as a new one (source `MANUAL`); the send goes through the normal queue, so opt-out, do-not-contact, daily caps and the WhatsApp 24-hour rule all apply. Checks run before the lead is created, so a send that can't go out leaves nothing behind.

## API (additions)

All under the session cookie; responses are JSON; errors are `{ error }` with a 4xx/5xx status.

| Method & path | Who | Purpose |
|---|---|---|
| `GET /api/whatsapp/conversations?view=all\|unread\|mine\|unassigned\|archived&q=&inMessages=&employee=&account=&leadStatus=&from=&to=&page=` | `whatsapp` feature | Chat list (scoped) + `unread` count |
| `GET /api/whatsapp/conversations/:id?before=<messageId>` | can see chat | Chat, lead, consent, 60 messages per page |
| `PATCH /api/whatsapp/conversations/:id` `{ read?, archived?, assignedUser? }` | assignee / admin | Mark read (sends blue ticks), archive, assign (employees can only claim unassigned) |
| `POST /api/whatsapp/conversations/:id/messages` JSON `{ type: "text", text, replyTo? }` \| `{ type: "template", templateId }` \| `{ type: "note", text }`, or multipart `file`, `caption`, `replyTo` | assignee / admin | Send from the chat's number |
| `GET /api/whatsapp/media/:messageId[?download=1]` | can see chat | Stream an attachment from Meta |
| `PUT /api/whatsapp-accounts/:id/assign` `{ userId \| null }` | Company Admin | Assign a number to an employee |
| `POST /api/leads/assign` `{ ids, userIds, mode: "single" \| "round_robin" }` | Company Admin | Assign / reassign leads |
| `GET /api/inbox?folder=inbox\|starred\|drafts\|sent\|trash&q&unread=1&account&page` | `email` feature | Inbox folders |
| `POST /api/inbox/drafts` · `GET`, `PUT`, `DELETE /api/inbox/drafts/:id` | `email` feature (own drafts) | Save / open / update / discard a draft |
| `POST /api/inbox/send` (JSON, or multipart `payload` + `files`) `{ mode: "new"\|"reply"\|"reply_all"\|"forward", sourceKind?, sourceId?, accountId?, to, cc, bcc, subject, html, draftId? }` | `email` feature | Send mail from the Inbox |
| `PATCH /api/inbox/:id` `{ read?, starred?, restore? }` · `DELETE /api/inbox/:id[?forever=1]` | `email` feature | Read / star / trash / restore / delete forever |
| `GET`, `DELETE /api/inbox/sent/:id` | `email` feature | Read a sent email · remove it from Sent |
| `POST /api/inbox/bulk` `{ kind, ids, action }` | `email` feature | Bulk actions |
| `POST /api/messages/manual` `{ channel, to, name?, accountId, templateId? , text? \| subject + html?, scheduledAt? }` | Company Admin, employees with email / whatsapp | Send to a typed-in email or number (adds or matches the lead) |
| `PATCH /api/templates/:id` `{ shared: boolean }` | Company Admin | Share an employee's template with the team, or make it personal again |
| `POST /api/leads/bulk` `{ ids, action: "tag", tags }` | `leads` feature | Bulk tagging |
| `PATCH /api/leads/:id` `{ whatsappConsent: { status, source } }` | `leads` feature | Record opt-in / opt-out |
| `GET /api/notifications`, `POST /api/notifications { ids? }` | any user | Bell list; mark read |
| `GET /api/events` | any user | Server-Sent Events stream |
| `GET\|POST /api/webhooks/whatsapp` | Meta (signed) | Verification and events (messages, statuses) |

## Tests

```bash
npm test                  # unit tests (24h window, webhook parsing, media rules, status order, round-robin, realtime scope)
npm run test:integration  # end-to-end WhatsApp flow on MongoDB + Redis, in a throwaway <db>_test database
```

The integration test only stubs the HTTP calls to Meta. For a real check, use Meta's test number: add it under
WhatsApp Settings, point the webhook at `${APP_URL}/api/webhooks/whatsapp`, and message it from your phone.

After upgrading, run `npm run seed` once: it links existing numbers to their company and creates the new indexes.

## Security

- JWT (HS256) in an httpOnly, SameSite=Lax, Secure cookie. Every API handler re-checks the user in the DB, so disabled users and revoked sessions (`tokenVersion`) are rejected.
- Two roles: **Super Admin → User**. The Super Admin adds users, blocks/unblocks them, and switches features
  (Lead Search, Leads, Campaigns, Email, WhatsApp, Templates, Follow-ups, Activity, Analytics) on or off per user.
  Features are enforced per route on the server and hidden in the UI; changes apply on the user's next request.
- Data isolation: each user only sees the leads they added (and the follow-ups, activity, messages and campaigns for them).
  The Super Admin sees everyone's data, a team dashboard (users, active/blocked, leads) and a page per user.
  Businesses are shared de-dup records, so two users can each have their own lead for the same business.
- Upgrading from the old 5-role model: run `npm run seed` once — it maps old roles to Users with matching features,
  assigns owners to existing leads/activity/messages, and swaps the one-lead-per-business index for one-per-user.
- `proxy.ts` blocks unauthenticated requests and cross-origin mutations (CSRF).
- Provider credentials are encrypted with AES-256-GCM (`ENCRYPTION_KEY`) and never returned by the API.
- Zod validation on every input. Redis rate limits on login, search, sends and exports.
- Audit log for logins, exports, sender changes, campaign actions and user management.
- Webhooks are HMAC-verified. Tracking and unsubscribe links are signed.
- Website email discovery is SSRF-guarded (public IPs only, size and time limits).
- CSV/XLSX exports are protected against formula injection. Security headers (HSTS, frame-deny, nosniff) are set.

## Project layout

```
src/
  app/(app)/…          pages (dashboard, lead-search, leads, campaigns, email, whatsapp, …)
  app/api/…            route handlers
  components/          UI (layout, search, leads, campaigns, charts, common, ui = shadcn)
  lib/                 shared constants, Zod schemas, types, API client
  server/lib/          env, db, redis, auth/JWT, crypto, rate limit, audit, API wrapper
  server/models/       Mongoose models (one per collection)
  server/services/     places, leads/dedupe, email, whatsapp, campaigns, sender, export, events
  server/queue/        BullMQ queues
  worker/index.ts      background worker entrypoint
  proxy.ts             auth/CSRF gate
scripts/seed.ts
```

## Scripts

`dev` · `build` · `start` · `worker` · `worker:dev` · `seed` · `lint` · `typecheck` · `test` · `test:integration`
