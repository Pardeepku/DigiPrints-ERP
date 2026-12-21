# Security Specification: Digital Printing ERP

## Data Invariants
1. Every document write requires an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
2. `saini.pardeep45@gmail.com` (verified email) is bootstrapped as `Super Admin`.
3. Every single-document target path uses `isValidId()` matching `^[a-zA-Z0-9_\-]+$` (max 128 chars).
4. Users cannot self-assign `Super Admin` or modify their own `role` / `active` status.
5. Financial records (`invoices`, `payments`, `stock_transactions`, `audit_logs`) cannot be permanently deleted by non-admins; `stock_transactions` and `audit_logs` are append-only.
6. Every record carries `createdBy` (verified against `request.auth.uid` on create) and timestamps validated against safe types.
7. Every string field is bounded with explicit `.size()` checks; numeric amounts are non-negative where required.
8. Arrays (like `items` on quotations/orders/invoices/purchases or taxonomy lists in settings) are bounded with `.size()` limits.

## Role-Based Access Control Matrix
- **Super Admin**: Full read/write/manage across all ERP collections and settings.
- **Manager**: Manage customers, vendors, products, inventory, quotations, job orders, production, purchases, machines, notifications, and view reports.
- **Sales Executive**: Manage customers, quotations, job orders, cost estimates; read products and invoices.
- **Production Operator**: Read products, machines, job orders; update production fields/status and log stock consumption on job orders.
- **Accountant**: Manage invoices, payments, expenses, purchases; read customers, vendors, orders, reports.
- **Viewer**: Read-only access to assigned operational records (default role for newly invited unknown Google sign-ins until Super Admin promotes them).

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/customers` -> PERMISSION_DENIED
2. Unverified admin email spoof (`email: saini.pardeep45@gmail.com`, `email_verified: false`) -> PERMISSION_DENIED
3. Self-escalation on `/users/{uid}` setting `role: 'Super Admin'` -> PERMISSION_DENIED
4. Invalid ID poisoning `/products/../../../bad$id` -> PERMISSION_DENIED
5. Shadow field injection (`isVerified: true`) on `/customers` create -> PERMISSION_DENIED
6. Cross-user `createdBy` spoofing on `/invoices` create -> PERMISSION_DENIED
7. Deleting an immutable `/stock_transactions/{id}` record -> PERMISSION_DENIED
8. Deleting an immutable `/audit_logs/{id}` record -> PERMISSION_DENIED
9. Oversized 10KB `name` string on `/products` -> PERMISSION_DENIED
10. Production Operator modifying `/business_settings/main` -> PERMISSION_DENIED
11. Sales Executive modifying `/users/{otherUid}` role -> PERMISSION_DENIED
12. Deleting `/invoices/{id}` as non-admin -> PERMISSION_DENIED
