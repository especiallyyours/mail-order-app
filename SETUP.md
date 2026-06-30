# Setup Guide — Mail Order Desk

## Step 1 — Run the database schema

1. Open your Supabase project → SQL Editor
2. Copy the entire contents of `supabase/schema.sql`
3. Paste and click **Run**

This creates all tables, roles, statuses, and the private storage bucket from scratch.
Safe to re-run at any time — it drops and recreates everything cleanly.

---

## Step 2 — Create your Admin user

1. Supabase → Authentication → Users → **Invite user** → enter your email
2. After accepting the invite, run in SQL Editor:

```sql
update public.profiles set role = 'admin' where email = 'your@email.com';
```

---

## Step 3 — Create remaining users

Repeat for each team member, then set their role:

| Person | Role value |
|--------|-----------|
| Data entry staff | `uploader` |
| Check/payment approver | `check_encashment_approver` |
| Person creating Shopify orders | `order_manager` |
| Customer service | `cx_agent` |
| Manager | `admin` |

```sql
update public.profiles set role = 'check_encashment_approver'
where email = 'janell@especiallyyours.com';
```

Admins can also change roles from the app: **Users** menu → dropdown next to each person.

---

## Step 4 — (Optional) Email alerts for refund expiry

1. Free account at resend.com → verify especiallyyours.com domain → copy API key
2. Add to `.env.local`:
```
RESEND_API_KEY=re_xxxxxxxxxxxx
RESEND_FROM_EMAIL=orders@especiallyyours.com
```

---

## Step 5 — Run the app

```bash
npm run dev
```

Open http://localhost:3000 and sign in.
