# POWER.md: roles, permissions and limits

This file sets out who can do what in the Warehouse ERP. The rules come from `lib/perms.ts`, and the Admin can change them for each person under **Users & logins**.

---

## 1. The idea in one paragraph

Every login has a **role**. The role gives a starting set of **permissions** (what they can open and do) and **limits** (how far they can go on their own). The Admin can switch individual permissions on or off for one person and change their limits without changing anyone else. **Separation of duties** stops one person completing a risky job alone: nobody approves their own order, big orders go to the Admin, and loyalty changes need the Admin's approval before customers see them. Every approval, permission change, loyalty change and hand-given point is written to the **Activity log**, and nobody can edit or delete it.

---

## 2. Roles at a glance

| Role | Works in | Can do | Can't do | Limits (default) |
|---|---|---|---|---|
| **Admin** (`admin`) | `/admin` | Everything: users, permissions, limits, prices, settings, approvals of any size, puts loyalty live | - | None |
| **Purchasing manager** (`purchasing`) | `/admin` | Buy stock, purchase orders, suppliers, categories, best time to buy; approves store POs | Accounts, users, loyalty, money dashboards | Approves store POs up to **$5,000** |
| **Warehouse staff** (`warehouse`) | `/admin` | Receive goods, pick, pack, dispatch, stock counts, store requests, transfers | See cost prices or stock value, raise or approve orders, accounts | - |
| **Accounts** (`accounts`) | `/admin` | Payments, banking, journals, tax, credit control, financial statements, money dashboards; views loyalty cost (read-only) | Raise orders, receive stock, change loyalty | - |
| **Marketing & loyalty** (`marketing`) | `/admin` | Design the loyalty programme (drafts), send it for approval, members, wishes, points by hand | Put a programme live or pause it, money dashboards, buying | Points by hand: **500** at a time |
| **Sales person** (`sales`) | `/sales` | Bills customers at the counter (Point of Sale), adds new customers, takes client orders (invoice + picking list), sees own orders, customers' credit and dues, products and selling prices, loyalty members, own target and commission, own tasks; selling documents (invoices, customers, quotations, delivery notes, price lists, offers) | See cost prices or margins, change prices or credit limits, see other sales people's numbers, stock, buying or accounts | Till discount **5%** |
| **Store manager** (`store`) | `/store` | Their own store: Point of Sale, stock requests, store POs (go to central approval), members, points by hand | Approve their own POs, see other stores | Till discount **10%** (and never more than the till's own cap) · Points by hand: **100** at a time |
| **Executive** (`executive`) | `/executive` | Every dashboard and report, read-only | Change anything | - |

Head-office roles (Admin, Purchasing, Warehouse, Accounts, Marketing) share the `/admin` workspace. Each person only **sees** the menu items they have permission for, and typing the address of a page they can't use shows "No access".

**Demo logins**

| Role | Email | Password |
|---|---|---|
| Admin | admin@erp.com | admin123 |
| Purchasing manager | purchasing@erp.com | buy123 |
| Warehouse staff | warehouse@erp.com | stock123 |
| Accounts | accounts@erp.com | accounts123 |
| Marketing & loyalty | marketing@erp.com | market123 |
| Sales person | sales@erp.com | sales123 |
| Store manager | store1@erp.com | store123 |
| Executive | exec@erp.com | exec123 |

The four new head-office logins are under **Head-office staff logins** on the login page.

---

### The Sales person portal (`/sales`)

| Menu | What it's for |
|---|---|
| Dashboard | Sales this month against target, commission, customers near their credit limit, orders being picked, product prices and customer credit at a glance |
| New order | Pick the customer and products; places the invoice and the warehouse picking list, checks credit and stock |
| Point of Sale (billing) | Open a shift, ring up counter bills, take payment, close the shift. Discount up to 5% (or the till's own limit) |
| My orders | Every order they took: invoice, what's unpaid, and whether the warehouse has picked it |
| My customers | Credit left, money due and overdue, last order, own sales this month; one tap to order or send a WhatsApp payment reminder |
| Products & prices | What's free to sell and the selling price (never the cost) |
| Loyalty members | Look up a member and their points |
| ERP → Selling | Invoices, customers, quotations, delivery notes, price lists and offers |
| My target & commission | Own sales against target and commission |
| My tasks | Tasks the Admin gave them |

Warehouse floor work the old Rep portal had (packing, dispatch, scanning, stock counts, returns) is now done by head-office Warehouse staff. The counter (billing) stays with the sales person.

## 3. The permissions

| Group | Permission (key) | What it allows |
|---|---|---|
| Dashboards | Money dashboards (`money`) | Sales, cash, profit and cost figures; Executive overview, cash-flow forecast, sales trends, loyalty cost card |
| | Cost prices & margins (`costs`) | Cost prices, margins, supplier rates, stock value. Without it, stock value shows as "Hidden" |
| | Reports (`reports`) | Open and export reports, read-only. Financial statements also need `money` or `accounts` |
| Buying | Buying (`buy`) | What to reorder, purchase orders, suppliers, categories, best time to buy, the **Category range** (approve products for the supermarkets, and block a supplier for a product) and **Supplier terms** (agreed prices, case sizes, lead time, payment days, minimum order, volume discount) |
| | Approve store purchase orders (`po.approve`) | PO approvals, up to the person's PO limit; and **Store orders**: approving the combined order per supplier (no PO limit there, because prices are already agreed; the Executive can never approve) |
| Warehouse & stores | Warehouse & stores (`stock`) | Receive, pick, pack, dispatch, counts, store requests, transfers |
| Selling | Selling (`sell`) | Point of Sale, invoices, customers, quotations, client orders |
| Accounting | Accounting (`accounts`) | Payments, banking, journals, tax, credit control, statements |
| Loyalty | Loyalty: members (`loyalty.use`) | Add members, look up and use points |
| | Loyalty: points by hand (`loyalty.points`) | Add or remove points, up to the person's points limit |
| | Loyalty: design programme (`loyalty.design`) | Edit the programme in the builder and send it for approval |
| | Loyalty: approve & go live (`loyalty.live`) | Approve changes, put the programme live, pause it |
| Admin | Team (`team`) | Tasks, sales targets and commission |
| | Users & permissions (`users`) | Create logins; change roles, permissions and limits |
| | Business settings (`settings`) | Company details, tax, approval rules |
| | Activity log (`audit`) | Read and export the activity log |

**Default permissions per role**

| Permission | Admin | Purchasing | Warehouse | Accounts | Marketing | Sales person | Store | Executive |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| money | ✓ | | | ✓ | | | | ✓ |
| costs | ✓ | ✓ | | ✓ | | | | ✓ |
| reports | ✓ | ✓ | | ✓ | ✓ | | | ✓ |
| buy | ✓ | ✓ | | | | | | |
| po.approve | ✓ | ✓ | | | | | | |
| stock | ✓ | | ✓ | | | | | |
| sell | ✓ | | | | | ✓ | ✓ | |
| accounts | ✓ | | | ✓ | | | | |
| loyalty.use | ✓ | | | | ✓ | ✓ | ✓ | |
| loyalty.points | ✓ | | | | ✓ | | ✓ | |
| loyalty.design | ✓ | | | | ✓ | | | |
| loyalty.live | ✓ | | | | | | | |
| team | ✓ | | | | | | | |
| users | ✓ | | | | | | | |
| settings | ✓ | | | | | | | |
| audit | ✓ | | | | | | | |

---

## 4. Limits

| Limit | Where it's checked | What happens over the limit |
|---|---|---|
| **Approve POs up to $** (`poApprove`) | PO approvals | "PO-xxxx is $X. Your approval limit is $Y: it needs the Admin." The order stays waiting for the Admin. |
| **Points by hand** (`points`) | Loyalty member → Adjust points | "Your limit is N points at a time. Ask the Admin for more." |
| **Till discount %** (`discountPct`) | Point of Sale discount | The lower of the person's limit and the till's own maximum applies. The Admin has no cap. |

---

## 5. Separation of duties

1. **Store orders (central buying):** head office sets the range and the supplier terms; the system works out each store's order; the store manager only checks it (fixing quantities or the shelf count) and sends it; all stores' orders are combined by supplier, and the **purchasing team** approves each combined order. Approval doesn't go to the Admin, the Executive or directors: prices and terms were agreed beforehand. Store managers can't choose suppliers or prices, and can't order products that aren't approved. Head office can block a supplier for one product (not the product itself); stores then buy it from the cheapest supplier that isn't blocked.
2. **Older store POs and big orders** (the PO approvals page) still go to the Admin above the approver's PO limit.
3. **Warehouse** receives goods but doesn't raise or approve orders and doesn't see costs.
4. **Accounts** pays and reconciles but can't create orders or receive stock.
5. **Loyalty:** Marketing designs, the Admin approves and puts it live (section 6).
6. **Users & permissions:** only people with `users` (the Admin by default) can change logins. A person can't remove their own `users` permission.

---

## 6. Loyalty: who has the power

| Step | Who | What happens |
|---|---|---|
| Design | Marketing (`loyalty.design`) or the Admin | Edits the programme in the builder. **Save draft** keeps it without changing how bills earn today. |
| Send for approval | Marketing | **Send to Admin for approval**. The Admin sees "Waiting for your approval" on the dashboard and in the builder, with a plain summary of what changed. |
| Approve & go live | Admin (`loyalty.live`) | **Approve and go live** (or **Send back** with a reason). Member balances are converted so they keep the same dollar value. |
| Pause | Admin | Bills go back to the standard points rules. |
| Version history | Anyone who can open the builder | Every version that went live or was paused, with who designed it, who approved it, and what changed. **Restore as draft** brings an old version back; it still has to be approved. |
| Points by hand | Marketing (≤ 500), Store manager (≤ 100), Admin (no limit) | Needs a reason. Logged with who, how many and why. |
| Use points at the till | Cashier / store staff (`sell` + `loyalty.use`) | Earn and redeem by the live programme's rules. They can't change rules. |
| See the cost | Admin, Accounts (`money` or `accounts`) | The **Loyalty cost** card: rewards given this month, used at the till, given by hand, and the dollar value customers still hold. |

### Campaigns, insights and referrals

| Page | Who can change it | Who can look |
|---|---|---|
| Customer insights (segments, customer list) | - | Admin, Marketing, Accounts |
| Campaigns (send to WhatsApp / SMS / email) | Admin, Marketing | Accounts |
| Auto campaigns (rules that run every day) | Admin, Marketing | Accounts |
| Referrals (record a referral, settings) | Admin, Marketing | Accounts |

Store managers and reps keep using members and points at the till, but don't see these pages. Sending a campaign, switching an auto campaign on or off and recording a referral are all written to the Activity log.

---

## 7. Activity log

**Admin → Users & reps → Activity log** (`/admin/activity`, needs `audit`).

The log records:
- Store PO approved or rejected, with its value or the reason.
- Logins created or changed, and permissions and limits changed.
- Loyalty drafts saved, sent for approval, approved, sent back or paused.
- Points given or taken by hand, with the reason.

You can filter by area and person, search the log, and export it to Excel or CSV. It keeps the latest 5,000 entries.

---

## 8. How the Admin customises a person

1. Open **Users & logins**, then **⋯ → Edit** on the person.
2. Pick their **role**. This loads the default permissions and limits.
3. Under **Permissions**, switch individual permissions on or off. Changes from the role default are marked, and the row shows "Custom permissions".
4. Set their **limits**: Approve POs up to $, Points by hand, Till discount %.
5. **Reset to role** removes every custom change.

### Asking for a permission

1. When a head-office person opens a page they can't use, the **No access** page tells them which permission it needs. They can click **Request permission** and add a reason.
2. The Admin gets a red notification in the bell, for example "Marco Rossi is asking for 'Approve store purchase orders'". **Users & logins** also shows a **Permission requests** box.
3. The Admin can then do one of three things:
   - **Approve:** switches on exactly what was asked.
   - **Edit permissions:** opens the person's editor with the permission already switched on, so the Admin can change anything else and set limits before saving. For example, give "Approve store purchase orders" with a $500 limit.
   - **Decline:** turns the request down, with an optional reason.
4. The person gets the answer in their bell, and the page opens straight away once approved. Every request and answer is written to the Activity log.

Each person's home page lists **What you can do** and their limits, so staff always know where their authority ends.

---

## 9. For developers

| File | Purpose |
|---|---|
| `lib/perms.ts` | `PERMS`, `ROLE_META`, `can()`, `canAny()`, `limitsOf()`, `routeAllowed()`, `canModule()`, `portalOf()` |
| `lib/audit.ts` | `logAudit()` writes to `data.audit` |
| `lib/erp/loyaltyControl.ts` | Draft → request → approve or go live → history; `pointsCost()` |
| `lib/demoStaff.ts` | The four demo head-office logins |
| `app/[portal]/layout.tsx` | Blocks head-office pages a login has no permission for |
| `components/Shell.tsx` | Hides menu items a login can't open |
| `components/StaffHome.tsx` | Home page for non-Admin head-office staff |
| `app/[portal]/activity/page.tsx` | Activity log |

To add a permission, add it to `PERMS` and to the roles that should have it in `ROLE_META`, then guard the page with `can(user, "key")` or add a route rule to `ROUTES`.

This is a demo. Data is kept in the browser, so these checks organise the work but don't replace server-side security. A production version must enforce the same rules on the server.
