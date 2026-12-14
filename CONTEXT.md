# Lolelink Admin

Admin console for operating the Zemen marketplace: providers, services, customers, bookings, and related platform controls.

## Language

**Operations Admin**:
A marketplace operator who keeps providers, services, catalog, bookings, customers, and notifications running day to day. They do not handle money or platform configuration.
_Avoid_: Super admin, finance admin, support admin, viewer

**Finance domain**:
Money movement and money config: payouts, payments, wallets, taxes, payment settings, Chapa balances.
_Avoid_: Billing (unless referring to customer invoices specifically)

**Job Request**:
A customer's posted request for work that providers can bid on, managed as part of customer operations.
_Avoid_: Contact message, support ticket, booking (a Booking is an accepted/scheduled job)

**Booking**:
An accepted or scheduled job linking a customer and provider (or worker) for a service.
_Avoid_: Job Request, opportunity, lead

**Looking**:
The hire-pipeline stage for open match work: Job Requests without a Booking, plus pending Service Offers waiting on a provider response.
_Avoid_: Calling Looking a Booking column, inventing placeholder bookings, putting accepted offers (already booked) in Looking

**Service Offer**:
A customer-proposed custom price on a catalog service (`allowsCustomOffer`). Lives in `service_offer` until the provider accepts, rejects, or cancels; accept creates a Booking at `offered_price`.
_Avoid_: Job Request, treating an accepted offer Booking as still Looking

**Hire stage**:
Ops progress of a Booking after Looking: Upcoming (to connect), Testing (trial window), or Hired (engaged). Independent of mobile job status and payment status.
_Avoid_: Overloading booked_service.status, treating payment as hire stage

**Hire Action**:
A short required step that moves a card between hire stages (or Looking→Booking). The column change is the result of completing the step, not a free label flip.
_Avoid_: Silent hire_stage PATCH, drag-and-drop stage change with no checklist

**Start testing**:
The Hire Action from Upcoming → Testing. Requires trial start date and trial end date (default start + 2 days); note is optional.
_Avoid_: Flipping to Testing with no window, treating payment as a Start testing gate

**Mark hired**:
The Hire Action into Hired (from Testing or Upcoming). Requires explicit confirm plus a hire note; unpaid payment soft-warns but does not block.
_Avoid_: Silent hire_stage=hired click, treating payment_completed as the hire gate

**Needs discussion**:
A flag on a Looking Job Request or a Booking that needs ops conversation, without changing hire stage.
_Avoid_: A fifth Kanban column, parking items out of their stage

**Document verification**:
Reviewing a provider's uploaded identity/business documents (approve/reject). Owned by Operations Admin via provider verify access.
_Avoid_: Documents catalog, document types

**Provider/customer lifecycle**:
Operational moves on marketplace actors: create/edit, archive/restore, delete, convert customer→provider, and activation payment. Owned by Operations Admin via customers/providers write access.
_Avoid_: Finance payout approval, role/admin management

**Admin API**:
A server endpoint used by the admin console to read or change privileged marketplace data. Access is gated by an admin's permissions for that domain.
_Avoid_: Public API, mobile app API, Payment Webhook

**Payment Webhook**:
An external payment-provider callback that reports a payment or transfer event. Proven by the provider's signature or shared secret, not by an admin session.
_Avoid_: Admin API, admin helper route

**Booking document**:
A compliance file attached to one booking (health, FDRE police, guarantor/teyaz, both-side agreement, payment policy). Distinct from provider KYC verify-documents.
_Avoid_: Document verification, internal admin documents library

**Cycle reminder**:
An admin-facing milestone before a recurring booking’s currentPeriodEnd (15/10/5/3/2/0 days). Send is manual SMS/push from the Reminders board; send state lives in cycleReminderLog. Separate from payment-due reminders.
_Avoid_: Auto-cron notify, nextCycleDue alone, payment-due reminder

**Payment-due reminder**:
An admin-facing collection nudge on the payment schedule (first day, +14d biweekly for half plan, or month-start for full). Built from clearanceMeta; send log lives in clearanceMeta.reminderLog. Manual SMS/push only.
_Avoid_: Cycle reminder, auto-charge Telebirr, cron workers

**Ereft-sourced provider**:
A provider whose companies row name matches app_settings.commission_tiers.ereftCompanyMatch (default "ereft"). Gets 30% first-month agreement fee instead of 15%.
_Avoid_: Hard-coded company id, renaming companies for detection

**Clearance**:
The recurring salary plan on a hire booking (`clearanceMeta`): provider salary, payment plan (half/full), derived customer monthly, platform fee, and first-month agreement fee. Drives payment-due reminders and cycle math. Independent of Money rails (Chapa / bank receipts) and of mobile job status.
_Avoid_: Treating clearance as “mark paid”, conflating agreement % of salary with bank-to-admin % of job total

**Customer monthly**:
The single number the customer is told each month: providerSalary + platformFee. Never presented as “salary + fee”.
_Avoid_: Showing platform fee as a separate customer line item

**Agreement fee**:
One-time first-month cut of providerSalary (30% Ereft / 15% other). Later months are 0. Stored split in clearanceMeta; not folded into ongoing adminCommission.
_Avoid_: Recurring percent every month

**Payment plan**:
How the customer clears customerMonthly: half (50% day 1 + 50% every two weeks) or full (100% on each month start). First day also includes agreement fee when isFirstMonth.
_Avoid_: Service prePayment as the clearance schedule

**Booking commission**:
ETB platform fee on the booking as adminCommission. Suggested from recurring rules (salary <20k→1000, ≥20k→2000); first-month agreement fee stays in clearanceMeta. Admin may edit and save on history.
_Avoid_: Old 500/1000/1500 bands, percent-only commission UX on history

**Payment rail**:
How money reaches Zemen or the provider for a booking: on platform (Chapa/wallet), bank to admin, or cash to provider. A single booking can use more than one rail over time.
_Avoid_: Treating every collection as Chapa, folding bank-to-admin into hybrid “cash to provider”

**On platform**:
Money collected through Zemen’s payment stack (Chapa, wallet, or admin mark-paid as platform). Stored as the booking’s platform-collected amount.
_Avoid_: Bank transfer to Admas, cash handed to the provider

**Bank to admin**:
Customer pays by bank transfer to ops (e.g. Admas). Ops records a bank receipt and may allocate it into half salary, agreement fee, and half booking commission. Not platform wallet collection and not cash to provider.
_Avoid_: Hybrid settlement cash-to-provider, Chapa totalAmount, mark paid without a receipt

**Cash to provider**:
Off-platform cash the customer pays the provider directly. The remainder after platform/bank collection toward job total.
_Avoid_: Bank to admin, on-platform collection

**Downpayment / first collection**:
First money taken toward a hire. Half plan: often 50% salary + 50% fee + 15%/30% of job total (may split across Chapa + bank). Full plan: 100% of customer monthly (salary + fee) + the same initial % of job total (e.g. 16k + 2.4k = 18.4k bank). Follows clearance payment plan.
_Avoid_: Always assuming half split, calling every bank transfer a tiny Chapa-style percent

**Job total**:
The agreed full price for the booking. For recurring hire, job total = provider salary + recurring platform fee (usually ETB 1,000 / 2,000), i.e. the customer monthly. Ops may change it when provider or pricing renegotiates; independent of how much is already collected.
_Avoid_: Platform-collected amount, treating job total as salary alone

**Bank receipt**:
One recorded bank-to-admin payment on a booking (amount, when, optional reference) with an optional allocation split. The payment timeline is the ordered list of platform collections and bank receipts.
_Avoid_: Wallet ledger rows as the only history, overwriting job total to mean “paid”

**Agreement fee / initial commission**:
One-time first-month cut (30% Ereft / 15% other) calculated as % of job total, collected in the first installment alongside half salary + half recurring fee. It does not reduce “still owed” on salary + recurring fee (after a full first installment, still owed = the other half). Later months are 0. Not the same as ongoing recurring commission (1k/2k).
_Avoid_: Recurring percent every month, treating agreement fee as the recurring 1k/2k fee, subtracting agreement fee from still-owed salary+fee
