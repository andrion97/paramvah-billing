# Paramvah Billing

GST quotations and invoices on your own letterhead. The app is built with **Next.js (TypeScript, Tailwind)**, hosted on **Vercel**, and stores its data in **Supabase**: Postgres, Auth and Storage. Everything runs on free plans.

- **`/`** is a landing page for your portfolio.
- **`/demo`** is the full app with a fictional business. Visitors' data stays in their own browser (localStorage and IndexedDB), and nothing is uploaded.
- **`/app`** is your real app. Only the owner's account can sign in, and Postgres Row Level Security protects every row.

> **Status: Phase 1.** This covers setup, sign-in, business, bank, GST, numbering, terms and appearance settings, letterhead upload, the drag-to-set content area and test PDFs. Phases 2 to 5 add documents, layout customisation, history, payments and email.

---

## Setup (about 20 minutes, one time)

You need free accounts on **GitHub**, **Vercel** and **Supabase**. You can sign in to Supabase and Vercel with GitHub.

### 1. Create the Supabase project

1. Go to <https://supabase.com/dashboard> and click **New project**.
   - **Name:** `paramvah-billing`
   - **Region:** *South Asia (Mumbai)*
   - **Database password:** create one and keep it safe. The app itself doesn't need it.
2. Wait about 2 minutes for the project to start.
3. Open **SQL Editor → New query**. Paste the whole contents of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and click **Run**. You should see *Success. No rows returned*. This script:
   - creates the tables;
   - turns on the security rules, so each person sees only their own rows;
   - adds the numbering functions;
   - creates a private `files` storage bucket.

   It's safe to run again.
4. **Stop strangers signing up.** Go to **Authentication → Sign In / Providers**. Keep **Email** on, and turn **Allow new users to sign up** off. Save.
5. **Create your login.** Go to **Authentication → Users → Add user → Create new user**. Enter your email (for example `Paramvahconstructions24@gmail.com`) and a strong password, tick **Auto Confirm User**, and click Create.
6. **Copy two values** from **Project Settings → API Keys** (or **Data API**):
   - the **Project URL**, which looks like `https://abcd1234.supabase.co`;
   - the **Publishable key**, which looks like `sb_publishable_…`. If your project only shows an *anon* key, use that instead.

### 2. Put the code on GitHub

1. On GitHub, click **New repository**, name it `paramvah-billing`, choose Public (if you want to show the code) or Private, and **don't** add a README.
2. In a terminal, inside this project folder, run:
   ```bash
   git init
   git add .
   git commit -m "Phase 1"
   git branch -M main
   git remote add origin https://github.com/<your-username>/paramvah-billing.git
   git push -u origin main
   ```
   If you'd rather not use the terminal, on the empty repo page click **uploading an existing file** and drag in everything except `node_modules` and `.next`.

### 3. Deploy on Vercel

1. Go to <https://vercel.com/new> and **import** the `paramvah-billing` repository. Vercel detects Next.js automatically.
2. Open **Environment Variables** and add these three:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | your Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | your Publishable (or anon) key |
   | `OWNER_EMAIL` | the email of the user you created in step 1.5 |

3. Click **Deploy**. After about a minute you get a link like `https://paramvah-billing.vercel.app`.
4. Open it, click **Sign in**, and use the email and password from step 1.5.

Every push to GitHub redeploys the app automatically.

### Optional: run it on your computer

Install Node.js 20 or later, then run:

```bash
npm install
cp .env.example .env.local   # then fill in the three values
npm run dev                  # http://localhost:3000
npm test                     # unit tests (GST, numbering, rupees, dates)
```

---

## Phase 1: what to test

1. **Landing and demo.** Open the site, click **Try the live demo**, and look around. **Reset demo** on the dashboard puts it back to the start.
2. **Sign in.** Go to `/login`. A wrong password should show a clear error, and the right one should take you to `/app`. Sign out from the bottom of the sidebar.
3. **Settings → Business.** The details are pre-filled from your letterhead. Add the signatory name, then try a wrong GSTIN (change its last character). Save should refuse it.
4. **Bank.** Fill in your bank details and save. A wrong IFSC is refused.
5. **GST.** The defaults are Regular registration, SAC 9954, and rates of 0, 5, 18 and 40% with 18% as the default. Please confirm the right rates with your CA.
6. **Numbering.** You should see `QT/26-27/0001` and `INV/26-27/0001`. To continue an existing invoice book, type the next number in **Start at** and click **Set**. It can only go forward.
7. **Letterhead.**
   - Upload `Paramvah_Constructions_Letterhead.pdf`, which is sent separately and isn't in the repo. Exporting your Word file to PDF from Word also works and gives exact fonts.
   - Drag the dashed box edges to mark the content area.
   - Make test PDFs with 12, 35, 120 and 300 rows. In each one, check that:
     - the header and footer appear on every page;
     - the table header repeats on each new page;
     - "Page x of y" appears;
     - nothing runs into the stripes at the bottom.
   - Then click **Save margins**.
8. **Appearance.** Pick a colour and the app changes immediately. Make a test PDF to see it in the PDF too.
9. **Phone.** Open the link on your phone and use the ☰ menu.

---

## Good to know

- **Free Supabase projects pause** after a week with little activity. If the app says it can't reach the server, open the Supabase dashboard and click **Restore project**. The demo keeps working regardless.
- **Backups:** Supabase's free plan has no automatic backups. Until the export feature arrives in Phase 5, you can download any table as CSV from **Table Editor → Export**.
- **Commercial use:** Vercel's free Hobby plan is for personal, non-commercial projects. If you start using this for real Paramvah invoices, check Vercel's terms.
- **Never delete or edit** rows in the `documents` table by hand. The database refuses deletes, and it refuses changes to issued documents.

## How it's built

| Concern | Approach |
|---|---|
| Hosting | Vercel (static pages and a small `proxy.ts` that guards `/app`) |
| Data | Supabase Postgres with RLS on every table (`owner_id = auth.uid()`) |
| Numbering | `counters` table with a row lock, plus a unique `(owner, type, fy, seq)` constraint. Financial year runs April to March |
| Immutability | Trigger blocks deletes and edits to issued documents; storage has no update or delete policy |
| PDFs | `@react-pdf/renderer` lays out the content inside the margins; `pdf-lib` places your letterhead PDF under every page. Runs in the browser, so the preview and the saved PDF match exactly |
| Previews | `pdfjs-dist` draws pages to canvas (works on phones) |
| Demo | Same UI and logic, with a browser-only store (`src/lib/store/demo.ts`) |

```
src/
  app/            routes: / (landing), /login, /app/*, /demo/*
  components/     Shell, pages, PDF preview & margin editor, UI controls
  lib/            money, dates, GST, numbering, settings, pdf/, store/ (live + demo), supabase/
supabase/migrations/0001_init.sql   database schema & security
tests/            unit tests (npm test)
```
