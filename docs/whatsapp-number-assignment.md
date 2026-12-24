# WhatsApp numbers, employees and chats

## Rules

- A Company Admin connects the company's WhatsApp Business numbers. Employees can't add numbers.
- Several employees can share one number. Each employee has **at most one** active number.
  The database enforces this with a unique index (`one_active_number_per_employee`), so two admins assigning at the same moment can't break it.
- Numbers and employees must be in the same company.
- An employee with no number can't start WhatsApp messages, direct or campaign. They can still answer chats they already handle.
- Each chat is one customer on one number. It always replies from that number.
- Each chat belongs to one employee: the lead's owner. When a lead is reassigned, its chats move with it and keep their history.
- A customer who matches no lead goes to the company's **unassigned inbox**. Only the Company Admin sees it. Chats are never given to an employee at random.
- An employee moved to another number keeps their existing chats, which keep replying from the old number. Only new conversations use the new number.
- Employees see only their own chats. A Company Admin sees every chat in the company and can reassign any chat. The Super Admin sees everything.

## Data

| Collection | What it holds |
|---|---|
| `whatsappAccounts` | The numbers: `company`, `wabaId`, `phoneNumberId`, `displayPhone`, `status`, `active`, and the access token (encrypted, never returned). |
| `whatsappNumberAssignments` | `company`, `whatsappAccount`, `user`, `active`, `assignedAt`, `assignedBy`, `removedAt`, `removedBy`. Ended assignments are kept as history. |
| `conversations` | One chat: `company`, `whatsappAccount`, `phoneNumberId`, `waId` (customer, E.164), `lead`, `assignedUser`, `status`, `unreadCount`, `lastMessageAt`. Unique on (`whatsappAccount`, `waId`). |
| `waMessages` | `company`, `conversation`, `direction` (IN / OUT / NOTE), `type`, `text` / `media`, `providerMessageId` (Meta id, unique, so duplicate webhooks are ignored), `status`, `sentBy`. |

## API

All routes need a signed-in user. Errors return `{ error }` with the status shown.

### `GET /api/whatsapp-accounts`
- **Company Admin:** every company number. Each number includes `employees: [{ id, name }]`.
- **Employee:** only their assigned number, with `assignedToMe: true`. The list is empty if they have none.

### `POST /api/whatsapp-accounts` (Company Admin)
Connects a number. Body: `{ name, phoneNumberId, wabaId, accessToken, displayPhone?, dailyLimit? }`. The number is checked with Meta before it is saved.

### `POST /api/whatsapp-accounts/:id/employees` (Company Admin)
Puts an employee on this number. Body: `{ userId, move? }`.
- `200 { ok, previousAccountId, accountId }`
- `409` if the employee already has another number. Send `move: true` to end that assignment and start this one.
- `409` if the employee is already on this number.
- `400` if the user isn't an active employee of the number's company.
- `404` if the number belongs to another company.

### `DELETE /api/whatsapp-accounts/:id/employees/:userId` (Company Admin)
Takes the number away from the employee. Their existing chats stay theirs. Returns `404` if they weren't on this number.

### `DELETE /api/whatsapp-accounts/:id` (Company Admin)
Removes a number and ends all of its assignments. Returns `409` while an active campaign uses it.

### `PATCH /api/whatsapp/conversations/:id`
`{ read?: true, archived?: boolean, assignedUser?: id | null }`. Only admins may set `assignedUser`. The change is audited with `from` and `to`.

### Sending
`POST /api/messages/whatsapp`, campaigns and `POST /api/messages/manual` accept only the employee's own number. An employee gets a `403` with a clear message if they use another number or have none. One exception for messages from a lead's page: if the lead already has a chat that the employee handles, the message goes out from that chat's number.

### Webhook
`POST /api/webhooks/whatsapp` checks the company's app-secret signature. It finds the number by `phone_number_id` and the lead by the customer's phone (preferring leads owned by that number's employees). It stores the message once and notifies only the chat's employee, or the Company Admin for unassigned chats. Live updates (`/api/events`) go only to that employee and the company's admins.

### Auto-reply
Each number has its own auto-reply (WhatsApp Settings → **Auto-reply**), off by default. It is saved with `PATCH /api/whatsapp-accounts/:id` and body `{ autoReply: { enabled, greeting, options: [{ key: "1"-"9", reply }] } }`.
- The greeting goes out once, on the first message a customer ever sends to that number.
- A reply that is only a menu number gets that number's answer, until someone from the team replies in the chat.
- Nothing is sent to customers who opted out, to do-not-contact leads, or for messages older than 24 hours.
- Chats stay unread for the team. Automatic messages show as "Auto-reply".

The Meta webhook must be set up (Keys & Credentials), because that is how incoming messages arrive.

## Audit log
`whatsapp_number.assign`, `whatsapp_number.move`, `whatsapp_number.unassign`, `whatsapp_account.connected`, `whatsapp_account.delete`, `conversation.assign`. Lead reassignment is logged as `leads.assign`, and chats follow the lead.

## Moving existing data
`npm run migrate:wa-assignments` prints what it would do. Add `-- --apply` to write. For each employee, it carries over the number they owned or added. Otherwise it carries over the one number they were picked for. Everyone else waits for their Company Admin. It is safe to run more than once.
