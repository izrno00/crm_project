# Flowdesk: Product Requirements Document

| | |
|---|---|
| Product | Flowdesk, a multi-business inquiry CRM |
| Document owner | Platform administrator (Ivan Zrno) |
| Status | Agreed for MVP development |
| Last updated | 2026-11-21 (public landing page agreed, §5.14). Earlier, 2026-11-20: ongoing conversations (follow-up replies and customer replies imported; messenger-style chat window); AI replies and follow-ups agreed, §5.13 |
| Related documents | [Tech.md](Tech.md) (architecture and implementation), [DB.md](DB.md) (database schema) |

This document describes **what** Flowdesk does and **why**. It does not cover how it is built; see Tech.md and DB.md for that.

---

## 1. Overview

### 1.1 Problem
Small businesses usually receive website inquiries as plain emails. Those emails get lost among other mail, nobody knows which ones have been answered, and there is no shared history of the conversation with each customer.

### 1.2 Solution
Flowdesk is one central CRM application that many independent businesses use at the same time. Each business connects its own website contact form(s) to Flowdesk. When a visitor submits the form, the inquiry appears in that business's Flowdesk dashboard. The business owner can review it, reply to the customer by email directly from Flowdesk, and track which inquiries still need attention.

### 1.3 Core idea
> A visitor submits a form on a business's website → the inquiry appears in that business's Flowdesk dashboard → the owner replies from Flowdesk → the customer receives the reply by email → when the customer answers by email, their answer appears in the same conversation in Flowdesk → the owner replies again, as often as needed.

### 1.4 Product principles
- **Focused.** Flowdesk is about inquiry management, not a general-purpose CRM.
- **Simple and polished.** The interface is clean and intuitive, and should need no training.
- **One application for everyone.** A new business is onboarded by configuration, not by a new app, database or deployment.
- **Isolated data.** A business can never see or change another business's data. The database enforces this, not just the user interface.
- **Website-agnostic.** Any website that can send an HTTP request can connect, whether it is built with Next.js, WordPress, plain HTML or anything else.

---

## 2. Goals and success criteria

### 2.1 Goals
1. Businesses receive all website inquiries in one dashboard instead of their email inbox.
2. Owners can see at a glance what needs attention: new and overdue inquiries.
3. Owners can hold the whole email conversation with a customer without leaving Flowdesk: they send replies and follow-ups from Flowdesk, and the customer's email answers appear in the same conversation.
4. The platform administrator can onboard a new business in minutes, without technical work per client beyond connecting the website form.
5. Owners who want it can let **AI answer new inquiries** and send follow-ups for them, based on their own business information, so no customer waits long for a first answer (§5.13).

### 2.2 Success criteria for the MVP
- A website form submission appears in the correct business's dashboard within seconds.
- An owner can find any inquiry by name, email or subject, and filter by status.
- An owner can send a reply. The reply's result (sent or failed) is shown clearly, and a failed reply can be retried.
- An owner can send follow-ups, and a customer's email answer appears in the inquiry's conversation within seconds, making the inquiry unanswered and unread again.
- With AI replies on, a new inquiry gets an AI reply after the chosen delay, unless the owner replied, marked it answered or archived it first, and follow-ups stop as soon as the customer answers.
- Two businesses on the platform cannot access each other's data under any circumstances.
- The administrator can create a business, invite its owner and connect a website through the admin area alone.

### 2.3 Non-goals (MVP)
- Customers do not log in to Flowdesk. They answer by email.
- Attachments and formatting in customer replies are not imported: Flowdesk keeps their plain text and lists attachment filenames.
- No invoicing, payments, sales pipeline, marketing or analytics beyond the dashboard.
- No public self-registration for businesses (planned; see §11).
- AI does not hold conversations. It writes only the first reply to an inquiry and up to two follow-ups; once the customer answers, the owner takes over (§5.13).

---

## 3. Users and roles

| Role | Who | Has a Flowdesk account? | Main capabilities |
|---|---|---|---|
| **Platform administrator** | The Flowdesk operator | Yes (admin access) | Create and configure businesses, invite owners, connect websites, configure sender identities, suspend or reactivate businesses |
| **Business owner** | One person per business (MVP) | Yes | Use the dashboard, manage inquiries, reply to customers, turn AI replies on or off and describe their business for the AI, manage business, email and account settings |
| **Website visitor / customer** | Anyone submitting a business's contact form | No | Submit an inquiry; receive email replies and answer them by email |

Notes:
- The MVP assumes **one owner per business** and **one business per owner**. The product is designed so that a business can later have several team members, and a person can later belong to several businesses.
- The platform administrator **cannot** read a business's inquiries, customers or messages inside Flowdesk. Admin access covers account and configuration management only.

---

## 4. Key concepts (glossary)

| Term | Meaning |
|---|---|
| **Business** | An independent company using Flowdesk. It has its own settings, connected websites, customers, inquiries and messages. |
| **Owner** | The person who manages a business in Flowdesk. |
| **Connected website (source)** | A website or form that is allowed to send inquiries to a business. A business can have several. Each has its own **form key** and a list of allowed website addresses. |
| **Form key** | A public identifier placed in a website's form so Flowdesk knows which business and website an inquiry belongs to. It is not a password; security comes from the allowed-address check and the spam controls. |
| **Inquiry** | One form submission: name, email, subject, message, date and time, and which website it came from. |
| **Customer** | A person who has contacted a business, identified by email address. Inquiries from the same email to the same business are grouped under one customer. |
| **Message** | One email in an inquiry's conversation. It is either **outgoing**, a reply or follow-up the owner sent from Flowdesk, or **incoming**, a customer's email answer that Flowdesk imported. |
| **Reply / follow-up** | An outgoing message. The first one answers the inquiry; later ones are follow-ups. There is no limit. |
| **Customer reply** | An incoming message: the customer's email answer to one of the owner's replies. |
| **Conversation (communication history, timeline)** | Everything that happened on an inquiry, oldest first: the original inquiry, the owner's replies, the customer's replies, failed sends, and status changes such as archiving. It is shown as a chat thread. |
| **Reply address** | A private Flowdesk email address unique to each inquiry. It is the Reply-To of every reply, so when the customer answers, the email comes back into Flowdesk and lands on the right inquiry. |
| **Sender identity** | The "From" name and address that customers see on replies. |
| **AI replies** | An optional feature a business turns on in Settings. While it is on, Flowdesk's AI writes and sends the first reply to each new inquiry after a delay the owner chooses, and up to two follow-ups (§5.13). |
| **AI reply / AI follow-up** | An outgoing message written by the AI instead of the owner. It is sent with the business's sender identity and signature, plus a short note that AI helped prepare it. |
| **Business information (for AI)** | What the owner tells the AI about the business: about, services, estimated prices, working hours, and optional details. The AI answers only from this information. |
| **Scheduled AI message** | An AI reply or follow-up that is waiting for its send time. Until then it can be cancelled by the owner or by events such as a manual reply (§5.13). |

---

## 5. Functional requirements

Requirement IDs are used for traceability in development and testing.

### 5.1 Website connection and inquiry intake

| ID | Requirement |
|---|---|
| INT-1 | Each business can have **one or more connected websites**. Each connected website has a name, a form key, a list of allowed website addresses, and an active/inactive state. |
| INT-2 | A connected website submits inquiries to Flowdesk with these fields, **all required**: **name**, **email**, **subject**, **message**. |
| INT-3 | Flowdesk accepts a submission only if the form key is valid, the connected website is active, the business is active, and the request comes from one of that website's **allowed addresses**. |
| INT-4 | Flowdesk always validates submissions on its side: required fields, a valid email format and maximum lengths. Invalid submissions are rejected with a clear error the website can show. |
| INT-5 | Flowdesk limits how many submissions it accepts in a short time period (per visitor and per website), and rejects oversized requests. |
| INT-6 | **Optional spam trap (honeypot):** a website may include a hidden field that humans never fill in. If the field is filled, Flowdesk silently discards the submission, but the visitor still sees a normal success result. Websites that do **not** include this field must still work normally. |
| INT-7 | A website can either show the result itself (for JavaScript-based forms), or have Flowdesk send the visitor back to a "thank you" page on the business's own website (for plain HTML forms). That page must be on one of the allowed addresses. If a plain HTML form does not name its own success or error page, Flowdesk shows its own simple result page instead: a "Thanks, your message was sent" page on success, or a page that lists which fields need fixing, with a **Go back** button that returns to the form with the visitor's text still in it. |
| INT-8 | Each stored inquiry records **which connected website** it came from, and its submission date and time. |
| INT-9 | If the email address has contacted this business before, the new inquiry is linked to the **existing customer**; otherwise a new customer is created. |
| INT-10 | Visitors do **not** receive an automatic confirmation email in the MVP. |
| INT-11 | Owners can see, read-only, an **Integration guide** for each connected website. It contains a copy-paste HTML form and a JavaScript example with the form key filled in, plus a short privacy-notice line for the form. |
| INT-12 | Only the platform administrator can add connected websites, change allowed addresses, deactivate a website or replace its form key. |

### 5.2 Accounts, sign-in and onboarding

| ID | Requirement |
|---|---|
| AUTH-1 | There is **no public sign-up** in the MVP. The administrator creates the business and **invites the owner by email**. |
| AUTH-2 | The invitation email contains a link. On opening it, the owner sets their name and password and lands in their dashboard. |
| AUTH-3 | Owners sign in with **email and password**, and can sign out. |
| AUTH-4 | **Forgot password:** the owner enters their email, receives a reset link and sets a new password. |
| AUTH-5 | Sessions persist between visits. When a session expires, the owner is sent to the sign-in page and returned to where they were after signing in. |
| AUTH-6 | Owners can change their **name**, their **login email** and their **password**. A login email change must be confirmed from **both the current and the new address**. A password change asks for the **current password**, then the new password twice. |
| AUTH-7 | All account emails (invitation, password reset, email change) are **Flowdesk-branded** and come from a Flowdesk address. |
| AUTH-8 | All pages except the landing, sign-in, password and invitation pages require a signed-in user. |
| AUTH-9 | The design must allow adding **public self-registration later** without reworking onboarding. A self-registered business would start in a "pending" state until approved. |

### 5.3 Dashboard

The dashboard shows the owner, at a glance, what needs attention.

| ID | Requirement |
|---|---|
| DASH-1 | Four stat cards with **all-time** counts. Archived inquiries are excluded from every count. **Total inquiries** counts every inquiry. **New** counts unanswered inquiries whose customer last wrote less than 48 hours ago. **Awaiting response** counts unanswered inquiries whose customer last wrote 48 hours ago or more. **Answered** counts inquiries whose customer's latest message has been answered by a sent reply or a manual mark (§6). A conversation reopened by a customer reply counts as New or Awaiting again. |
| DASH-2 | An **activity chart**: inquiries received per day for the **current week, Monday to Sunday** (in the business's timezone; days that have not happened yet show 0). Bars are labelled with the weekday (Mon … Sun). |
| DASH-3 | **Recent inquiries**: the 5 most recently **received** inquiries, each linking to its detail page. A customer reply does not move an older inquiry into this list. |
| DASH-4 | **Needs attention**: unanswered inquiries, the one waiting longest first. The wait is counted from the customer's latest message, so a reopened conversation shows how long the customer's reply has been waiting. It links to the full list filtered to unanswered ones, sorted by oldest activity. |
| DASH-5 | **Recent activity feed**: the last 6 events for the business (inquiry received, **customer replied**, reply sent, reply failed, marked as answered or unanswered, archived, restored), each linking to its inquiry. |
| DASH-6 | Clicking a stat card opens the inquiry list filtered to that status. |
| DASH-7 | When the business has no inquiries yet, the dashboard shows a helpful empty state that explains inquiries appear once the website form is connected. It links to the Integration guide once that guide exists (the Integration tab is built after the dashboard). |
| DASH-8 | Dashboard data is loaded when the page is opened or refreshed. It does not update live while the page stays open. |

### 5.4 Inquiry list

| ID | Requirement |
|---|---|
| LIST-1 | A table of the business's inquiries showing status, customer name, customer email, subject, connected website (when the business has more than one), **last activity** date/time and received date/time. **Last activity** is the time of the latest sent reply or customer reply, or the received time when there is none. Status changes do not count. When a conversation has replies, a conversation icon next to the subject shows the number of messages, the original inquiry included. Failed replies are not counted. |
| LIST-2 | **Unread** inquiries are visually highlighted. Unread means not opened since it arrived or since the customer last replied. The number of unread inquiries is shown in the navigation. |
| LIST-3 | **Filter by status:** All (non-archived), Unanswered (New + Awaiting response), New, Awaiting response, Answered, Archived. |
| LIST-4 | **Search** by customer name, email or subject. Message text is not searched. |
| LIST-5 | **Sort**: Latest activity (default), Oldest activity, Newest received, Oldest received. Old links that sort by received date keep working. |
| LIST-6 | **Pagination** at 20 inquiries per page. |
| LIST-7 | The current filter, search, sort and page are kept in the page address, so the browser Back button and shared links restore the same view. |
| LIST-8 | Archived inquiries appear only under the **Archived** filter. |

### 5.5 Inquiry detail

| ID | Requirement |
|---|---|
| DET-1 | Shows **customer information**: name and email, plus a list of **other inquiries from the same customer** (linking to them). |
| DET-2 | Shows the **original inquiry**: subject, message, submission date and time (in the business's timezone) and which website it came from. |
| DET-3 | Shows the **current status** (New / Awaiting response / Answered) and whether it is archived. |
| DET-4 | Shows the **conversation** in a **chat window** styled like a web messenger (agreed 2026-11-20), oldest first. The original inquiry and the customer's replies are bubbles on the **left**; the owner's replies are bubbles on the **right**. Bubbles show **only the message text**, always in full: no avatars, no sender names, no To / From / Subject, and no "Show full email". The original inquiry is a plain bubble with its message only (its subject, website and received time are in the header and the Details card). Status changes (marked answered or unanswered, archived, restored) are small centred chips between the messages. |
| DET-4a | **Dates and times:** messages are grouped by day under a centred day chip ("Today", "Yesterday", or the date). Under a bubble only the time is shown (for example "09:24"); the full date and time appear on hover. Times use the business's timezone. |
| DET-4b | **"New" marker:** a divider labelled "New" appears before the customer replies that arrived since the owner last opened the inquiry. |
| DET-4c | **Scrolling:** the chat window has a fixed height that fills the screen and scrolls inside itself. Every message is loaded (no "Show earlier messages" button). On open it scrolls to the "New" marker when there is one, otherwise to the latest message at the bottom. |
| DET-4d | Single messages cannot be deleted. They are removed only with their inquiry or customer. |
| DET-4e | **Owner's messages:** under each one a small line shows its status and time, "Sent · 09:24". A failed one shows "Failed", the plain-language reason and **Retry**; one stuck in sending shows "Unknown" and Retry (REP-8, REP-9). |
| DET-4f | **Grouping:** consecutive messages from the same side sit close together, and the time / status line shows only under the last one of the group. A failed or unknown message always shows its own status line and Retry. Notes on a customer reply (IN-3, IN-7, IN-9) show in a small muted line under that reply. |
| DET-4g | **AI in the conversation** (§5.13): AI replies and follow-ups are on the **right**, like the owner's, in a **soft violet** bubble. Their status line says "Sent by AI · 09:24" or "Follow-up 1 by AI · 09:24". A failed AI message shows "Failed" and the reason, **without** Retry. A **scheduled** AI message shows as a row at the end of the conversation, "AI reply scheduled for 14:30" (or "AI follow-up 1 scheduled for …"), with a **Cancel** button. An AI reply that was **skipped**, **cancelled** or could not be written shows as a small centred chip with the reason, for example "AI didn't reply: asks about a service not in your business info" or "AI reply cancelled: you replied". |
| DET-5 | Contains a **reply composer** docked at the bottom of the chat window (see §5.6). It is always there unless the inquiry is archived; then that spot shows a muted note: "This inquiry is archived. Restore it to reply." |
| DET-6 | Opening an inquiry marks it as **read**. The owner can **mark it as unread** again. A customer reply makes it unread again (IN-8). |
| DET-7 | Actions: **Mark as answered** / **Mark as unanswered** (see STAT-3), **Archive** / **Restore**, **Delete inquiry**, **Delete customer**. |
| DET-8 | **Delete inquiry** permanently removes the inquiry and its history, after a confirmation dialog. |
| DET-9 | **Delete customer** permanently removes the customer **and all of their inquiries and messages** (the owner's replies and the customer's replies), after a confirmation dialog that states what will be deleted. This supports privacy erasure requests. |

### 5.6 Replying to customers

| ID | Requirement |
|---|---|
| REP-1 | The owner writes a reply in a **plain-text** composer on the inquiry detail page and sends it. The composer is a minimal messenger-style input bar: a text field that grows with the text and a send button. It does not show To, From, Subject, the signature or which message will be quoted. A character counter appears only when the reply is close to the length limit. Enter adds a new line; Ctrl+Enter (Cmd+Enter on Mac) or the send button sends. |
| REP-2 | Every reply is emailed to the inquiry's **customer email address**, even when the customer answered from a different address. People the customer copied (Cc) are not included. |
| REP-3 | **From:** the business's sender identity. By default this is the business's sender name with a Flowdesk-provided address (for example "Acme Plumbing" at an address on Flowdesk's mail domain). The administrator can switch a business to an address on **its own domain** once that domain is verified. |
| REP-4 | **Reply-to:** the inquiry's **reply address** (§4). When the customer answers, the email comes back into Flowdesk (see Customer replies below), not to the business's inbox. This applies to every business; owners do not set a reply-to address. |
| REP-5 | **Subject:** "Re: " followed by the original inquiry subject. |
| REP-6 | **Body:** the owner's text, then the business's **signature**, then the customer's **latest message quoted** below: their latest reply, or the original inquiry when they have not replied yet. The signature and the quote are added to the email only; the conversation shows just the owner's text. The email uses a simple, clean layout with the business name and logo. A plain-text version is included. |
| REP-6a | **Threading:** every follow-up refers to the earlier emails of the conversation, so it appears in the same thread in the customer's mail client. |
| REP-7 | If the business has enabled **"BCC me on replies"**, a copy of every reply and follow-up is sent to the business email. The signature is added to every one. |
| REP-8 | After sending, the reply appears in the communication history with a clear status. **Sent** means the email provider accepted the email. **Failed** means it was not accepted; a short, plain-language reason is shown (the provider's technical error is kept for support but not shown). "Sent" does not guarantee the email reached the inbox. Delivery tracking is out of scope for the MVP. |
| REP-9 | A failed reply has a **Retry** button that resends the same text, subject and recipient, using the business's **current** sender name, sender address and BCC settings and the inquiry's current reply address (so fixing a sender setting lets Retry succeed). The retried email keeps its place in the conversation and its original quote. The history shows the latest result. Failed replies cannot be discarded. Retry is not available on archived inquiries. |
| REP-10 | A successfully sent reply makes the inquiry **Answered** when it was written after the customer's latest message. A failed reply that was written earlier and is retried after the customer replied is still sent, but it does not answer the newer reply (§6). |
| REP-11 | **Follow-up replies.** The owner can send any number of replies on an inquiry. The composer stays at the bottom of the chat window after each send. A failed reply keeps its Retry button and does not block new replies. |
| REP-12 | **Customer replies are imported.** When the customer answers any reply by email, their answer appears in the inquiry's conversation (see Customer replies below). |
| REP-13 | The composer prevents sending an empty message and prevents double-sending from repeated clicks. |
| REP-14 | **Manual replies and AI** (§5.13): a manual reply cancels a scheduled AI reply on that inquiry. The owner's first reply on an inquiry handled by AI starts the AI follow-ups (AI-9); any later manual message cancels the follow-ups that are still scheduled. |

**Customer replies (incoming email)**

| ID | Requirement |
|---|---|
| IN-1 | A customer's email answer to a reply is imported into that inquiry's conversation within seconds. Duplicate deliveries of the same email are imported once. |
| IN-2 | **Matching:** an email is matched to its inquiry by the reply address it was sent to. If the address is missing (for example the customer typed a new email to an old thread), the email's threading information is matched to Flowdesk's earlier replies. An email that matches no inquiry is not shown anywhere. It is kept privately for 30 days (PRIV-6). |
| IN-3 | **Different sender:** when the answer comes from an address other than the customer's email, it is still imported, and the message shows "Sent from {address}". |
| IN-4 | **The business's own address:** when the email comes from the business email (for example the owner answered their BCC copy from their inbox), it is **not** imported, because it never reached the customer. The owner gets an email explaining that their email did not reach the customer and should be sent from Flowdesk (NOT-5). Exception: if that address is also the inquiry's customer email, the email is imported as a customer reply. |
| IN-5 | **Automatic emails** such as out-of-office replies, bounces and mailing-list messages are recognised from the email's technical headers (not its subject). They are not imported and change nothing. |
| IN-6 | **Plain text only:** formatted emails are converted to plain text. The customer's formatting is never displayed. The message shows only the customer's new text, in full. The quoted earlier conversation is not shown (the full email is still stored). When nothing is left after removing the quote, the full text is shown. |
| IN-7 | **Attachments** are not imported. The message lists their filenames ("2 attachments not imported: photo.jpg, plan.pdf"). A reply with only attachments shows "(No message text)". |
| IN-8 | **Effects of a customer reply:** the inquiry becomes **unanswered** again (New, then Awaiting response 48 hours after this reply) and **unread**. If it was archived, it is **restored** automatically, and the conversation shows "Restored because the customer replied". The activity feed shows "Customer replied". A customer reply that is older than the inquiry's latest answer does not reopen it. |
| IN-9 | **Very long replies** are shortened: the shown text after 20,000 characters, and the full email after 200,000. A shortened message says so. |
| IN-10 | Replies to a **suspended** business are still imported (its data is kept, SUS-3), but no notification is sent. |
| IN-11 | Emails sent to the reply address of a deleted inquiry match nothing (IN-2). |

### 5.7 Inquiry statuses and lifecycle

| ID | Requirement |
|---|---|
| STAT-1 | Status is **calculated automatically** from the time of the customer's latest message (the inquiry itself, or their latest reply) and whether that message has been answered. No scheduled background job is needed for status (see §6). (AI replies, §5.13, use one to send at the scheduled time; it does not affect how status is calculated.) |
| STAT-2 | The 48-hour threshold is **fixed** for all businesses and counts calendar hours (weekends included). |
| STAT-3 | **Mark as answered** sets an unanswered inquiry to Answered without sending an email, for example when it was handled by phone. It is also available after a customer reply. The timeline records "Marked as answered manually". **Mark as unanswered** undoes this, but is only available when the inquiry was answered manually and no sent reply answers the customer's latest message. Marking as answered also **cancels any scheduled AI reply or follow-up** on the inquiry (AI-11). |
| STAT-6 | A **customer reply reopens** an answered inquiry (IN-8). Sending a reply or marking it answered makes it Answered again. |
| STAT-4 | **Archive** hides an inquiry from the default list and from all dashboard counts and charts, without deleting it. **Restore** brings it back. This is how spam and irrelevant inquiries are handled. Archiving **cancels any scheduled AI reply or follow-up**; restoring does not schedule them again (AI-11). |
| STAT-5 | **Read/unread** is tracked separately from status. Unread means the owner has not opened the inquiry yet, or not since the customer's latest reply. |

### 5.8 Notifications

| ID | Requirement |
|---|---|
| NOT-1 | When a new inquiry arrives, Flowdesk emails a **notification to the business email**. The email shows the customer's name, the subject and a short preview, and links to the inquiry in Flowdesk. |
| NOT-2 | Notifications are **on by default** and can be turned off in the Notifications section of the Email settings tab. |
| NOT-3 | A failed notification never causes the inquiry or the customer reply to be lost or rejected. |
| NOT-4 | When a **customer replies**, Flowdesk emails the business email: the customer's name, the inquiry subject, a short preview of the reply, when it arrived, and an "Open in Flowdesk" button. The reply itself is not forwarded. It has its own toggle, "Email me when a customer replies", which is on by default. No email is sent while an earlier reply from the customer on that inquiry is still unopened, or when the business is suspended. |
| NOT-5 | When an email from the **business's own address** reaches an inquiry's reply address (IN-4), Flowdesk emails the business that it did not reach the customer, with an "Open in Flowdesk" button. This email has no toggle. |
| NOT-6 | **No extra emails for AI activity.** Flowdesk does not email the owner when AI sends, skips, fails or is cancelled. Everything is visible in the inquiry's conversation. The new-inquiry and customer-replied notifications work as before. |

### 5.9 Settings (business owner)

| Tab | Fields and behaviour |
|---|---|
| **Business** | Business name, business email, website, logo (optional image), timezone. |
| **Email** | Sender name, sender address (**read-only**; managed by the administrator), signature (plain text; defaults to owner name and business name), "BCC me on replies" toggle (off by default). A note explains that customers' replies appear in Flowdesk; there is no reply-to field. A **Notifications** section has two toggles, both on by default and both sent to the business email: "Email me about new inquiries" (NOT-2) and "Email me when a customer replies" (NOT-4). |
| **Integration** | Read-only list of connected websites: name, allowed addresses, form key, active/inactive. Each has copy-paste HTML and JavaScript examples and setup instructions. |
| **Account** | Owner name, login email (change with confirmation), password change. |

| ID | Requirement |
|---|---|
| SET-1 | An owner can view and change only **their own business's** settings. |
| SET-2 | All dates and times in the app and in emails are shown in the **business's timezone**. |
| SET-3 | Changes show a confirmation; invalid input shows a clear error next to the field. |

### 5.10 Platform administration

A minimal admin area, available only to platform administrators.

| ID | Requirement |
|---|---|
| ADM-1 | **Business list:** name, status (active / suspended / pending), owner, number of connected websites, creation date. |
| ADM-2 | **Create business:** business name, business email, website, timezone, owner name and owner email. This creates the business, generates its default sender identity, creates its first connected website from the website address, and **sends the owner invitation**. |
| ADM-3 | **Edit business configuration:** all business settings, plus the sender address and custom sending domain, which only the administrator can change. |
| ADM-4 | **Manage connected websites:** add, rename, edit allowed addresses, activate or deactivate, and **replace the form key** (the old key stops working immediately). |
| ADM-5 | **Resend the owner invitation** if it expired or was lost. |
| ADM-6 | **Suspend / reactivate** a business (see §5.11). |
| ADM-7 | The admin area does **not** show inquiries, customers or messages. Troubleshooting that needs customer data is done directly in the database console, outside Flowdesk. |

### 5.11 Business suspension

| ID | Requirement |
|---|---|
| SUS-1 | When a business is suspended, its owner cannot use Flowdesk. After signing in they see an "Account suspended" page with contact instructions. |
| SUS-2 | Inquiries sent to a suspended business are **rejected**. |
| SUS-3 | All data is **kept**. Reactivating restores full access immediately. |
| SUS-4 | Permanently removing a business is done by the administrator outside the MVP admin area. |
| SUS-5 | While a business is suspended, **no AI messages are sent**. Scheduled ones that come due during the suspension are cancelled ("AI reply cancelled: business suspended"). |

### 5.12 Privacy and data handling

| ID | Requirement |
|---|---|
| PRIV-1 | Each business's data is fully isolated from other businesses. |
| PRIV-2 | The provided form snippet includes a short privacy-notice line that the business can adapt and link to its own privacy policy. The line also says that replies may be prepared with the help of AI. |
| PRIV-3 | Owners can permanently delete an inquiry, or a customer with all of their data (DET-8, DET-9). |
| PRIV-4 | Visitor IP addresses are not stored in readable form. Only an anonymised value is kept, for spam and rate-limit protection. |
| PRIV-5 | Visitor data is used only so the business can respond to the inquiry. Flowdesk does not share it between businesses or with third parties beyond the email provider needed to send replies and to receive customers' replies, and, **only for businesses that turn AI replies on**, the AI provider (Anthropic) that writes the AI replies and follow-ups. The AI receives the inquiry, the conversation so far and the business information, and nothing from other businesses. |
| PRIV-6 | Data retention is handled manually in the MVP: data is kept until deleted. One exception: received emails that matched no inquiry (IN-2) or were not imported (IN-4, IN-5) are deleted automatically after **30 days**. |

### 5.13 AI replies and follow-ups (agreed 2026-11-20)

The owner can let AI answer new inquiries for them. While AI replies are on, every new inquiry gets an AI-written reply after a delay the owner chooses, followed by up to two short follow-ups if the customer doesn't answer. The owner can always step in: a manual reply, marking the inquiry answered, or archiving it stops what the AI had scheduled.

**Settings (Automations page)**

| ID | Requirement |
|---|---|
| AI-1 | The **Automations** page, opened from the sidebar, holds everything below in an **AI replies** section. It is saved with one Save button and shows a confirmation (SET-3). |
| AI-2 | **Business information** for the AI, as free-text fields of up to 1,000 characters each. **Required:** About, Services, Estimated prices, Working hours. **Optional:** Location / service area, Contact phone / booking link, FAQ, and **Extra instructions** (for example "write friendly and short replies"). |
| AI-3 | **AI replies switch**, off by default. It can only be turned on when all four required fields are filled in; until then it is disabled with a hint saying which fields are missing. |
| AI-4 | **Reply delay**: how long after an inquiry arrives the AI reply is sent: **5 min, 15 min, 30 min, 1 hour, 2 hours or 4 hours**. Default **30 min**. |
| AI-5 | **Follow-ups**: **None, 1 or 2**. Default **1**. |
| AI-6 | **"Try it" preview**: the owner types a sample inquiry (or uses a ready-made example) and sees the reply the AI would write with the settings currently in the form, saved or not. Nothing is sent or saved. The preview is rate-limited. |
| AI-7 | **Turning AI replies off** cancels every AI reply and follow-up still scheduled for the business. Turning it on again does not bring them back. |

**When the AI acts**

| ID | Requirement |
|---|---|
| AI-8 | **Scope:** only inquiries that **arrive while AI replies are on** are handled by AI. Inquiries that arrived earlier stay with the owner, also after AI is turned on. |
| AI-9 | **First reply:** when such an inquiry arrives, an AI reply is scheduled for **arrival time + the reply delay**. It is sent at any time of day; working hours are only information for the AI (AI-2). |
| AI-10 | **Follow-ups** are scheduled after the **first reply** on an AI-handled inquiry, whether that first reply was the AI reply or a **manual** reply from the owner (which cancelled the AI reply). Follow-up 1 is sent **48 hours** after the first reply; follow-up 2 is sent **48 hours** after follow-up 1, if the owner chose 2 follow-ups. The 48 hours count calendar hours, weekends included. After that, follow-ups stop. They are only scheduled and sent while AI replies are still on. |
| AI-11 | **What cancels scheduled AI messages** on an inquiry: a **manual reply** before the AI reply (cancels the AI reply; that manual reply then starts the follow-ups, AI-10); any **later manual message** from the owner (cancels the remaining follow-ups and starts nothing new); a **customer reply** (cancels all remaining follow-ups: a reply after the first message cancels both, a reply after follow-up 1 cancels follow-up 2); **Mark as answered**; **Archive**; the owner's **Cancel** button on the scheduled message (DET-4g); and **turning AI replies off** (AI-7). Deleting the inquiry or customer removes them too. Cancelled messages are never sent, and restoring an archived inquiry does not schedule them again. |
| AI-12 | **After the customer answers, the AI stops.** It never replies to a customer's reply. The inquiry becomes New and unread and the owner is notified as usual (IN-8, NOT-4); the owner takes over from there. |
| AI-13 | A follow-up whose number is higher than the business's current follow-up setting is not sent (for example when the owner changed 2 follow-ups to 1 after follow-up 1 was scheduled). |

**What the AI writes**

| ID | Requirement |
|---|---|
| AI-14 | The text is written **when the message is due**, using the business information and settings at that moment and the conversation so far. |
| AI-15 | **Language:** the AI writes in the **language of the customer's inquiry**, whatever language the business information is in. |
| AI-16 | **Facts:** the AI answers only from the business information. It never invents services, facts or policies. |
| AI-17 | **Prices:** it may quote only the estimated prices from the business information, always says they are estimates, and never makes up a price for something that is not listed. |
| AI-18 | **No commitments:** it never confirms a booking, an appointment, a date, a discount or any other promise. It may ask for the customer's preferred times or further details and say that the team will confirm. |
| AI-19 | **Skipping:** for spam, complaints, sensitive matters, and requests the business information doesn't cover, the AI **does not reply**. The inquiry stays unanswered for the owner, and the conversation shows "AI didn't reply" with a short reason (DET-4g). A skipped AI reply schedules no follow-ups. A follow-up can also be skipped when sending it would not make sense; then no further follow-up is sent. |
| AI-20 | **Follow-ups** are short, polite check-ins that refer to the earlier reply and the customer's request, without repeating it. Follow-up 2 is a gentle last check-in. |
| AI-21 | **Sender and format:** AI messages are sent exactly like manual replies (REP-2 to REP-7): the business's sender identity, the reply address, the signature, the BCC setting, the customer's latest message quoted below and threading. Under the signature, every AI message carries one short line: **"This reply was prepared with the help of AI."** It cannot be turned off. |
| AI-22 | The owner's **extra instructions** shape tone and style (for example "short and friendly"). They cannot override AI-16 to AI-19 or AI-21. |

**Status, display and limits**

| ID | Requirement |
|---|---|
| AI-23 | A sent AI reply or follow-up counts as a **sent reply**: the inquiry becomes **Answered** (§6), and a customer reply reopens it as usual. It does **not** change read/unread: the inquiry stays unread until the owner opens it. |
| AI-24 | **Failures:** if the AI text cannot be written or the email cannot be sent, Flowdesk **retries automatically** a few times over about 15 minutes. If it still fails, the conversation shows it as failed with a plain-language reason, the inquiry stays unanswered, and no follow-ups are scheduled from it. There is **no Retry button** for AI messages; the owner replies manually instead. |
| AI-25 | **Daily limit:** each business can send at most **100 AI messages (replies and follow-ups) in 24 hours**. Above the limit, the AI does not send; the conversation says so ("AI didn't reply: daily AI limit reached") and the inquiry waits for the owner. |
| AI-26 | AI replies are controlled by the **owner only**. The platform administrator has no per-business AI control. |
| AI-27 | The dashboard activity feed shows a sent AI message as "AI replied to {name}". |

### 5.14 Public website (landing page, agreed 2026-11-21)

The public page at `/` introduces Flowdesk to business owners. It is a single marketing page with a clean, light B2B SaaS look, and shows **real Flowdesk screenshots** taken from a demo business (DB.md §11). It never claims a feature Flowdesk doesn't have.

| ID | Requirement |
|---|---|
| LAND-1 | **Sections, in order:** header; hero; value proposition (a two-tone heading and three columns: Capture, Organize, Follow up, each with an interactive line drawing); features (one section: **Track inquiries**, **Reply by email**, **AI replies**, **Smart follow-ups**, highlighted in a list as the visitor scrolls); AI limits (dark: "Built to know its limits." with four limits, then how the AI handles an inquiry in three steps); pricing; FAQ; footer. |
| LAND-2 | **Header:** the Flowdesk logo, same-page links **Product**, **Features**, **Pricing** and **FAQ** (FAQ added 2026-11-22), and on the right **Get started** (LAND-3). On small screens the links move into a menu. |
| LAND-3 | **Calls to action:** every "Get started" button goes to the **sign-in page**. The header shows only "Get started" when signed out (the separate "Log in" link was removed 2026-11-22, as it led to the same page). There is no public sign-up (AUTH-1); a public demo account may come later. |
| LAND-4 | **Signed-in visitors** still see the landing page, but the header shows **"Go to dashboard"** instead of Login and Get started. It opens their home page (the dashboard, or the admin area for an administrator). |
| LAND-5 | **Screenshots** are real screens of Flowdesk in the light theme, taken from the demo business "Sparkle Home Cleaning". They never show real people's names or email addresses, or development test data. |
| LAND-6 | **Honest copy:** features and AI behaviour are described only as specified in §5.1–5.8 and §5.13. AI's limits (answers only from the business information, estimated prices only, skips what it shouldn't answer, writes in the customer's language) are presented as features. Anthropic is named only in the FAQ's privacy answer (PRIV-5). |
| LAND-7 | **No social proof:** no customer logos, testimonials or usage numbers until real ones exist. |
| LAND-8 | **Pricing is display-only:** three plans, **Starter $10/month** (everything except AI replies), **Pro $20/month** (everything) and **Pro yearly $200/year** ("2 months free"). There is no checkout, billing or plan enforcement in the app (billing stays out of scope, §10.2, §11.6). The yearly price is provisional. |
| LAND-9 | **FAQ:** six questions in an expandable list: website compatibility, whether customers need an account, whether replies come from the business, whether AI is required, data sharing, and how to get access. |
| LAND-10 | **Footer** (dark): tagline and a "Get started" button; product links (same-page); a contact email (placeholder `hello@flowdesk.app` until the domain exists, §12); links to **Privacy** (`/privacy`) and **Terms** (`/terms`); "© 2026 Flowdesk". |
| LAND-11 | **Legal pages:** `/privacy` and `/terms` are public placeholder pages with a title, a "Last updated" date, a note that the full text is coming, and the contact email. |
| LAND-12 | **Theme:** the public pages (`/`, `/privacy`, `/terms`) are always **light**, whatever the visitor's system or app theme. The app keeps its own light/dark setting. |
| LAND-13 | **Logo:** a small Flowdesk mark plus the "Flowdesk" wordmark. The same logo replaces the text-only wordmark in the app sidebar and on the sign-in pages. The mark alone is the browser-tab icon (favicon) and the iOS home-screen icon across the whole site (added 2026-11-22). |
| LAND-14 | **Motion:** hover transitions, a gentle fade-in of sections while scrolling, and a slow, staggered entrance of the hero on load (title, text and buttons blur into focus one after another, then the screenshot fades in). More landing motion is added section by section (user decision 2026-11-21). All of it is turned off when the visitor's device asks for reduced motion. |

---

## 6. Status rules

| Status | Rule | Shown in |
|---|---|---|
| **New** | Not answered **and** the customer's latest message arrived less than 48 hours ago | List, detail, dashboard "New" and "Needs attention" |
| **Awaiting response** | Not answered **and** the customer's latest message arrived 48 hours ago or more | List, detail, dashboard "Awaiting response" and "Needs attention" |
| **Answered** | A reply written after the customer's latest message was successfully sent, **or** the inquiry was manually marked as answered after it | List, detail, dashboard "Answered" |

The **customer's latest message** is the inquiry itself until the customer replies by email, and then their latest imported reply. A customer reply therefore makes an answered inquiry New again (unless the reply is older than the latest answer), and the 48-hour clock starts again from that reply.

Flags that combine with any status:

| Flag | Meaning |
|---|---|
| **Unread** | Not yet opened by the owner, or not since the customer's latest reply |
| **Archived** | Hidden from the default list and from all dashboard numbers; visible under the Archived filter |

A failed reply does **not** make an inquiry Answered. A sent **AI** reply or follow-up counts like any sent reply (AI-23).

---

## 7. Key user flows

### 7.1 Onboarding a new business (administrator)
1. The administrator opens the admin area and selects **Create business**.
2. They enter the business details, owner name and email, and the business's website address.
3. Flowdesk creates the business, its sender identity and its first connected website (with a form key), then sends the owner an invitation email.
4. The administrator (or the business's web developer) adds the form snippet from the Integration guide to the business's website.
5. The owner opens the invitation link, sets their name and password, and lands on the dashboard.
6. A test submission on the website appears in the dashboard.

### 7.2 Inquiry to reply (owner)
1. A visitor submits the contact form on the business's website.
2. The inquiry appears in Flowdesk as **New** and **Unread**. The owner receives a notification email (if enabled).
3. The owner opens the inquiry (it becomes read), reviews it, writes a reply and clicks **Send**.
4. The reply appears in the conversation as **Sent**; the inquiry becomes **Answered**.
5. The customer receives the email from the business's sender identity. If they answer, see §7.7.

### 7.7 Ongoing conversation (owner and customer)
1. The customer answers the owner's reply from their normal email client.
2. Within seconds, the answer appears in the inquiry's conversation in Flowdesk. The inquiry becomes **New** and **Unread** again (and is restored if it was archived), and the owner receives a "customer replied" email (if enabled).
3. The owner opens the inquiry. A "New" marker shows where the unread part starts, and the page scrolls to it.
4. The owner writes a follow-up in the composer at the bottom of the chat window. It quotes the customer's latest reply and threads with the earlier emails in the customer's mail client.
5. The follow-up appears as **Sent**; the inquiry becomes **Answered** again. This repeats for as long as the conversation goes on.

### 7.3 Failed send and retry (owner)
1. The owner sends a reply, and the email provider rejects it.
2. The history shows the reply as **Failed** with the reason; the inquiry remains unanswered.
3. The owner clicks **Retry**. On success, the reply changes to **Sent** and the inquiry becomes **Answered**.

### 7.4 Password reset (owner)
1. On the sign-in page, the owner clicks **Forgot password** and enters their email.
2. They receive a Flowdesk-branded reset email, open the link and set a new password.
3. They are signed in and taken to the dashboard.

### 7.5 Handling spam (owner)
1. An irrelevant or spam inquiry appears.
2. The owner opens it and clicks **Archive**. It disappears from the list and from all numbers.
3. If it was archived by mistake, the owner finds it under the **Archived** filter and clicks **Restore**. To remove it for good, they click **Delete**.

### 7.6 Suspension (administrator)
1. The administrator suspends a business.
2. The owner's next page load shows "Account suspended"; the website's form submissions are rejected.
3. When the administrator reactivates the business, everything works again with all data intact.

### 7.8 AI replies (owner and customer)
1. The owner opens **Automations**, fills in About, Services, Estimated prices and Working hours (and optionally the other fields and extra instructions), tries a sample inquiry with **Try it**, chooses the delay (e.g. 30 min) and the number of follow-ups (e.g. 1), turns **AI replies** on and saves.
2. A visitor submits the contact form. The inquiry appears as **New** and **Unread**, the owner gets the new-inquiry email (if enabled), and the conversation shows "AI reply scheduled for 14:30" with a **Cancel** button.
3. **If the owner does nothing,** at 14:30 the AI writes a reply in the customer's language and sends it. It appears in a violet bubble, "Sent by AI · 14:30", and the inquiry becomes **Answered** (still unread). Follow-up 1 is scheduled for 48 hours later.
4. **If the owner replies first,** the AI reply is cancelled ("AI reply cancelled: you replied"), and follow-up 1 is scheduled 48 hours after the owner's reply.
5. **If the customer answers** at any point, the remaining follow-ups are cancelled, the inquiry becomes New and unread, and the owner takes over (§7.7).
6. **If the customer stays silent,** follow-up 1 (and follow-up 2, 48 hours later, if chosen) is sent, and then the AI stops.
7. **If the AI decides not to reply** (spam, a complaint, a question the business information doesn't cover), the conversation shows "AI didn't reply" with the reason, and the inquiry waits for the owner.

---

## 8. Screens

| Screen | Who | Purpose |
|---|---|---|
| Landing page | Public | Marketing page: product, features, AI replies, pricing, FAQ, with Login / Get started (§5.14) |
| Privacy, Terms | Public | Placeholder legal pages linked from the landing page footer (LAND-11) |
| Sign in | Public | Email and password sign-in, link to Forgot password |
| Forgot password | Public | Request a reset link |
| Set new password | Via email link | Choose a new password |
| Accept invitation | Via email link | Set name and password for a new account (this replaces a public "Register" page in the MVP) |
| Account suspended | Owner of a suspended business | Explains the suspension, with contact instructions |
| Dashboard | Owner | Stats, chart, recent inquiries, needs attention, activity feed |
| Inquiries | Owner | Table with filter, search, sort and pagination |
| Inquiry detail | Owner | Customer info, status, the conversation as a chat thread (original inquiry, replies both ways), reply composer, actions |
| Automations | Owner | AI replies: switch, delay, follow-ups, business information for the AI, and "Try it" |
| Settings (Business, Email, Integration, Account tabs) | Owner | Manage business, email, integration info and account |
| Admin: businesses | Administrator | List of all businesses |
| Admin: create business | Administrator | Onboard a new business and invite its owner |
| Admin: business detail | Administrator | Edit configuration, connected websites, sender identity, status; resend invitation |

Navigation for owners is a sidebar with Dashboard, Inquiries (with unread count), Automations and Settings, plus the account menu (with sign out) and a light/dark theme switch. On small screens the sidebar collapses into a menu.

---

## 9. Non-functional requirements

| Area | Requirement |
|---|---|
| **Data isolation** | Isolation between businesses is enforced by the database's access rules, so even a bug in the user interface cannot expose another business's data. |
| **Security** | All traffic is encrypted (HTTPS). Secret keys never reach the browser. The public intake is protected by allowed-address checks, validation, size limits and rate limits. Every action re-checks that the user may perform it. |
| **Reliability** | An accepted inquiry is always stored before any notification is attempted. A failure in email sending never loses an inquiry or a reply draft. Failed replies are kept and can be retried. A failure of the AI or of the scheduler never affects intake, manual replies or customer replies; AI messages that fail are retried automatically (AI-24). |
| **AI timing** | Scheduled AI messages are sent within about **2 minutes** of their scheduled time. |
| **Performance** | Pages feel instant to navigate. The inquiry list loads one page at a time and stays fast with thousands of inquiries per business. |
| **Responsive design** | Every screen works on mobile phones, tablets and desktops. |
| **Accessibility** | Keyboard navigation, visible focus, labelled form fields, error messages tied to fields, and sufficient colour contrast (target: WCAG 2.1 AA). |
| **Language** | The interface and all emails are in **English**. All interface text is kept in one place so translations can be added later. Exception: the text of AI replies and follow-ups is written in the customer's language (AI-15); the fixed parts Flowdesk adds (the AI note, the quote header) stay in English. |
| **Theme** | Light and dark mode, with a switch. The public pages are always light (LAND-12). |
| **Time** | All dates and times follow the business's timezone. |
| **Branding** | The product is called **Flowdesk**. Emails to customers carry the business's identity (name, logo, signature); account emails carry Flowdesk's identity. |

---

## 10. MVP scope

### 10.1 In scope
- Invitation-based accounts, sign in / out, password reset, account settings
- Business accounts with full data isolation
- Multiple connected websites per business, with public intake, spam controls and an integration guide
- Customers grouped by email per business
- Dashboard: stat cards, weekly activity chart, recent inquiries, needs attention, activity feed
- Inquiry list: status filter, search, sort, pagination, unread highlighting
- Inquiry detail: customer info, original inquiry, history, actions
- Email conversations: replies and any number of follow-ups with business sender identity, signature, optional BCC, the customer's latest message quoted, threading, Sent/Failed status and Retry
- Customer replies imported into the conversation (plain text, attachment filenames only), reopening the inquiry as unanswered and unread
- Manual "mark as answered", archive/restore, delete inquiry, delete customer
- New-inquiry and customer-replied notification emails (toggles)
- AI replies and follow-ups (§5.13): business information for the AI, reply delay, 0–2 follow-ups, "Try it" preview, scheduled / skipped / cancelled AI messages in the conversation, automatic retries of AI messages, a daily limit
- Business, email, AI replies, integration and account settings
- Minimal admin area: businesses, onboarding, connected websites, sender identity, suspension
- Public landing page with display-only pricing, FAQ and placeholder Privacy and Terms pages (§5.14)
- Responsive layout, light/dark mode, English UI

### 10.2 Out of scope (MVP)
- Importing attachments or formatting from customer replies (filenames only)
- Re-fetching customer replies that the email provider could not deliver to Flowdesk (the provider's own retries are the only recovery)
- Live updates of an open page when a customer replies (consistent with DASH-8)
- Automatic confirmation email to visitors
- Email delivery, bounce and open tracking
- Automatic retries of failed **manual** replies (only AI messages are retried automatically, AI-24)
- AI replying to customers' replies, AI drafts for the owner to edit, and AI on inquiries that arrived before AI replies were turned on
- Sending AI messages only within working hours, and per-business AI controls for the administrator
- Rich-text replies, attachments, saved reply templates
- Customers page (customer directory)
- CSV export
- Configurable status thresholds or business-hours rules
- Multiple team members per business, roles and permissions UI
- Public self-registration
- Admin access to business customer data inside Flowdesk
- Automatic data-retention rules
- Invoicing and payments
- Languages other than English

---

## 11. Future roadmap

### 11.1 Confirmed: Invoicing
Businesses will be able to create and send invoices from their inquiry workflow:
- Create invoices linked to a customer and, optionally, an inquiry
- Add products/services, quantities, prices and taxes
- Generate downloadable PDF invoices
- Collect online payments through Stripe
- Email invoices and payment links to customers
- Track invoice status: Draft, Sent, Paid, Overdue, Cancelled
- Link payments to the relevant invoice, customer and business

*Designed for now:* customers are already stored as their own records per business, so invoices can attach to them directly.

### 11.2 In scope since 2026-11-20: Two-way email (customer replies in Flowdesk)
Customer replies sent from their normal email client appear in the inquiry's conversation. See REP-4, REP-12 and the Customer replies requirements (IN-1 to IN-11) in §5.6, plus NOT-4 and NOT-5.

### 11.3 In scope since 2026-11-20: Follow-up replies
The owner can send any number of replies on the same inquiry, and each follow-up threads with the earlier emails in the customer's mail client. See REP-6, REP-6a, REP-10 and REP-11.

### 11.4 In scope since 2026-11-20: AI replies and follow-ups
Owners can turn on AI-written first replies and up to two follow-ups, based on their own business information. See §5.13 (AI-1 to AI-27), DET-4g, REP-14, NOT-6 and PRIV-5.

### 11.5 Planned: Self-registration
Businesses sign up themselves and start in a "pending" state until approved or onboarded.

*Designed for now:* account creation and business creation are already separate steps that registration can reuse.

### 11.6 Potential
- **Multiple team members per business.** Already prepared: a person's access to a business is stored with a role, so employees can be added without restructuring.
- Internal notes on inquiries
- Inquiry priority levels
- File attachments
- Advanced analytics and reporting
- Automated email reminders for unanswered inquiries
- Custom inquiry forms and fields
- Subscription and billing management for Flowdesk itself
- Customers page / customer directory
- CSV export
- Email delivery and bounce tracking
- Automatic confirmation email to visitors
- Automatic data-retention rules
- Additional interface languages

---

## 12. Open items

| Item | Needed by | Notes |
|---|---|---|
| Buy a domain for Flowdesk | Before launch | Needed for the default sender addresses, account emails and the app address. Until then, development uses a test sender that only delivers to the developer's own email. |
| Verify the Flowdesk mail domain with the email provider | Before launch | One-time DNS setup |
| Receiving domain for reply addresses | Before launch | Development uses the email provider's own receiving domain. Before launch, reply addresses move to Flowdesk's own domain (e.g. `inbound.<domain>`). Replies to emails sent before the switch still arrive while the old receiving domain stays active |
| Privacy-notice wording for the form snippet | Before launch | Short generic line; each business links its own privacy policy |
| Support contact shown on the "Account suspended" page | Before launch | Email address of the administrator |
| Landing page contact email and legal pages | Before launch | The placeholder `hello@flowdesk.app` and the placeholder Privacy and Terms pages (LAND-10, LAND-11) are replaced with real ones once the domain exists |
| Final pricing | Before launch | The landing page prices are display-only; the $200 yearly price is provisional (LAND-8) |
| Anthropic account and production API key | Before AI replies go live | One Flowdesk key pays for all businesses' AI messages; the daily limit (AI-25) bounds the cost |
| Legal check of the AI wording | Before AI replies go live | The AI note in emails (AI-21) and the AI line in the form's privacy notice (PRIV-2), against the EU AI Act transparency rules and GDPR |
| Scheduler in production | Before AI replies go live | The Supabase cron job that triggers AI sending is set up per environment (Tech.md §18) |
