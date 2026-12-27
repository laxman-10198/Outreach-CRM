# WhatsApp numbers, mailboxes, employees and chats

## Rules

- A Company Admin connects the company's WhatsApp Business numbers. Employees can't add numbers.
- **One employee per number, one number per employee.** The database enforces both sides with unique indexes (`one_active_number_per_employee` and `one_active_employee_per_number`), so two admins assigning at the same moment can't break it.
- Numbers and employees must be in the same company.
- Chats belong to the **number**, not to the lead owner. Each chat is one customer on one number and always replies from that number. Whoever holds the number sees and answers all of its chats, old and new.
- When a number moves to another employee, all of its chats move with it. A number with no employee keeps its chats; the Company Admin can still read and answer them.
- Reassigning a lead does not move its chats.
- An employee with no number can't send WhatsApp messages, direct or campaign, and sees no chats.
- **Admins look at one number at a time** and switch with the number picker in the inbox header.
  - The Company Admin can switch between their company's numbers and reply on any of them.
  - The Super Admin can switch between every company's numbers but is **read-only**: no replies, notes, archiving or marking as read.

### Mailboxes (email)

- Same idea as WhatsApp: **one mailbox per employee** (unique index `one_mailbox_per_employee` on `emailAccounts.assignedUser`).
- An employee with no mailbox can connect one; it becomes theirs. A mailbox connected by the Company Admin starts unassigned, and the admin picks its employee on the Email page.
- Mail belongs to the mailbox. Employees see and answer only their own mailbox.
- The inbox shows one mailbox at a time. Admins switch by clicking a mailbox in the profile menu. The Company Admin can reply from their company's mailboxes; the Super Admin can read any mailbox but can't send or change mail.

## Data

| Collection | What it holds |
|---|---|
| `whatsappAccounts` | The numbers: `company`, `wabaId`, `phoneNumberId`, `displayPhone`, `status`, `active`, and the access token (encrypted, never returned). |
| `whatsappNumberAssignments` | `company`, `whatsappAccount`, `user`, `active`, `assignedAt`, `assignedBy`, `removedAt`, `removedBy`. Ended assignments are kept as history. |
| `conversations` | One chat: `company`, `whatsappAccount`, `phoneNumberId`, `waId` (customer, E.164), `lead`, `assignedUser` (the number's current employee, or null), `status`, `unreadCount`, `lastMessageAt`. Unique on (`whatsappAccount`, `waId`). |
| `waMessages` | `company`, `conversation`, `direction` (IN / OUT / NOTE), `type`, `text` / `media`, `providerMessageId` (Meta id, unique, so duplicate webhooks are ignored), `status`, `sentBy`. |
| `emailAccounts` | Mailboxes. `assignedUser` is the one employee who uses it, or null. |

## API

All routes need a signed-in user. Errors return `{ error }` with the status shown.

### `GET /api/whatsapp-accounts`
- **Company Admin:** every company number. Each number includes `employees: [{ id, name }]` (at most one).
- **Employee:** only their number, with `assignedToMe: true`. The list is empty if they have none.

### `POST /api/whatsapp-accounts` (Company Admin)
Connects a number. Body: `{ name, phoneNumberId, wabaId, accessToken, displayPhone?, dailyLimit? }`. The number is checked with Meta before it is saved.

### `POST /api/whatsapp-accounts/:id/employees` (Company Admin)
Gives this number to an employee. Body: `{ userId, move?, replace? }`. All checks run before anything changes.
- `200 { ok, previousAccountId, accountId }`
- `409` if another employee holds this number. Send `replace: true` to take it from them.
- `409` if the employee already has another number. Send `move: true` to end that assignment.
- `409` if the employee is already on this number.
- `400` if the user isn't an active employee of the number's company.
- `404` if the number belongs to another company.

### `DELETE /api/whatsapp-accounts/:id/employees/:userId` (Company Admin)
Takes the number away from the employee. Its chats stay on the number with no employee. Returns `404` if they weren't on this number.

### `DELETE /api/whatsapp-accounts/:id` (Company Admin)
Removes a number and ends its assignment. Returns `409` while an active campaign uses it.

### `GET /api/whatsapp/conversations`
Employees get their number's chats. Admins get one number's chats: `?account=<id>`, or the first number if none is given. The response includes `account` (the number shown) and `canReply` (false for the Super Admin).

### `PATCH /api/whatsapp/conversations/:id`
`{ read?: true, archived?: boolean }`. Chats can't be reassigned on their own; move the number instead. The Super Admin gets `403`.

### `PUT /api/email-accounts/:id/assignee` (Company Admin)
Body: `{ userId: id | null, move?, replace? }`. `409` if the mailbox belongs to someone else (`replace`) or the employee already has a mailbox (`move`). Audited as `email_account.assign` / `email_account.unassign`.

### Sending
`POST /api/messages/whatsapp`, campaigns and `POST /api/messages/manual` accept only a number the sender may use: an employee's own number, or any company number for the Company Admin. Otherwise `403` with a clear message. The Super Admin can't send.

### Webhook
One webhook for the whole platform. The Super Admin sets the Meta app secret and verify token under Keys & Credentials → **WhatsApp webhook**. Company Admins don't set it. Every company's numbers must belong to that Meta app.
- `GET /api/webhooks/whatsapp` answers Meta's verification with the platform verify token.
- `POST /api/credentials/whatsapp_webhook/verify-token` (Super Admin) generates a new 32-character token (letters and digits), saves it at once and returns it once. The old token stops working, so paste the new one in Meta and click **Verify and save**.

`POST /api/webhooks/whatsapp` checks the platform app-secret signature. It finds the number by `phone_number_id` (unique across companies), and only that number's company's messages and leads are touched. It finds the lead by the customer's phone. The chat goes to the number's employee. It stores the message once and notifies that employee, or the Company Admin when the number has none. Live updates (`/api/events`) go only to that employee and the company's admins.

### Auto-reply
Each number has its own auto-reply (WhatsApp Settings → **Auto-reply**), off by default. It is saved with `PATCH /api/whatsapp-accounts/:id` and body `{ autoReply: { enabled, greeting, options: [{ key: "1"-"9", reply }] } }`.
- The greeting goes out once, on the first message a customer ever sends to that number.
- A reply that is only a menu number gets that number's answer, until someone from the team replies in the chat.
- Nothing is sent to customers who opted out, to do-not-contact leads, or for messages older than 24 hours.
- Chats stay unread for the team. Automatic messages show as "Auto-reply".

The Meta webhook must be set up, because that is how incoming messages arrive.

## Audit log
`whatsapp_number.assign`, `whatsapp_number.move`, `whatsapp_number.unassign`, `whatsapp_account.connected`, `whatsapp_account.delete`, `email_account.assign`, `email_account.unassign`.

## Moving existing data
`npm run migrate:wa-assignments` prints what it would do. Add `-- --apply` to write. It is safe to run more than once.
- WhatsApp: each employee keeps the number they owned or added, unless another employee already holds it.
- Email: an employee's only self-connected, unassigned mailbox becomes theirs. Every other mailbox waits for the Company Admin.
