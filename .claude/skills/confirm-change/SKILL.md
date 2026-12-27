---
name: confirm-change
description: Use for EVERY change request in this project (new feature, bug fix, UI change, refactor, template, config, deploy). Before writing code, ask the owner short questions to confirm what they want; after the change, show what changed and ask whether to commit, push, and deploy to the server. Never commit, push, or deploy without an explicit "yes" in this turn.
---

# Confirm every change with the owner

The owner wants to approve each change in this CRM before and after it is made. Follow these three steps for every request that changes code, data, templates, configuration, or the server.

## 1. Before you change anything: confirm the request

Read the relevant code first so the questions are specific to this project. Then ask with the AskUserQuestion tool: 1 to 4 questions, each with 2 to 4 concrete options and your recommended option first.

Pick the questions that would actually change what you build, for example:

- **Who gets it:** Super Admin, Company Admin, employees (USER), or a combination.
- **Where it appears:** which page or menu, and where on the screen.
- **How it behaves:** what happens on edge cases, such as empty data, errors, limits, or a missing WhatsApp/email account.
- **Scope:** the minimum version now, or the fuller version.
- **Data:** whether existing records in production need changing, or only new ones.

Rules:

- Name the actual pages, roles, and fields in the questions. Don't ask generic questions like "Are you sure?"
- If the request is already clear and small (a typo, a one-line fix), ask one question confirming your plan in a sentence.
- Do not start editing files until the owner has answered.

## 2. Make and check the change

- Build it as confirmed. If you find something that changes the plan, stop and ask again.
- Run the checks: `npx tsc --noEmit -p .`, `npx eslint src scripts`, and `npm test`. For UI changes, also look at the page in a browser.
- Report honestly what passed, what failed, and what you could not test.

## 3. After the change: ask before commit, push, or deploy

Summarize in plain words what changed and how it was tested, then call the AskUserQuestion tool (single choice, so the owner clicks one option) with exactly:

> What should I do with this change?
> - Commit and push only
> - Commit, push, and deploy to the server
> - Commit locally only (don't push)
> - Leave it uncommitted, I want to review first

Rules:

- Always use the AskUserQuestion tool for this question, every time. Never write the options as plain text in your reply: the owner wants clickable options.
- Commit, push and deploy are the next steps of this skill. Run them only after the owner picks the option that includes them.

- Do only what the owner picks. Approval for one change does not cover the next one.
- Deploy only with the project's deploy script (it builds on the Mac). Never run `next build` on the server.
- After a deploy, check that https://lead.laximotechsolutions.com/api/health and the main website both return 200, and report the result.
- Never commit `.env*` files, keys, or credentials.
