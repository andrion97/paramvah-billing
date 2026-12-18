# Paramvah Billing

GST quotations and invoices on your own letterhead. The app is built with **Next.js (TypeScript, Tailwind)**, hosted on **Vercel**, and stores its data in **Supabase**: Postgres, Auth and Storage. Everything runs on free plans.

- **`/`** is a landing page for your portfolio.
- **`/demo`** is the full app with a fictional business. Visitors' data stays in their own browser (localStorage and IndexedDB), and nothing is uploaded.
- **`/app`** is your real app. Only the owner's account can sign in, and Postgres Row Level Security protects every row.

> **Status: Phase 2.**
> - **Phase 1:** setup, sign-in, settings, letterhead and test PDFs.
> - **Phase 2:** customers, items, new quotations and invoices with a live preview, drafts, issuing with numbers, saved PDFs, and a dashboard with recent documents.
> - **Still to come:** layout customisation (Phase 3), history and payments (Phase 4) and email (Phase 5).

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
4. Run [`supabase/migrations/0002_documents.sql`](supabase/migrations/0002_documents.sql) the same way. It adds the function that issues documents and numbers them in one step.
5. **Stop strangers signing up.** Go to **Authentication → Sign In / Providers**. Keep **Email** on, and turn **Allow new users to sign up** off. Save.
6. **Create your login.** Go to **Authentication → Users → Add user → Create new user**. Enter your email (for example `Paramvahconstructions24@gmail.com`) and a strong password, tick **Auto Confirm User**, and click Create.
7. **Copy two values** from **Project Settings → API Keys** (or **Data API**):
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
   | `OWNER_EMAIL` | the email of the user you created in step 1.6 |

3. Click **Deploy**. After about a minute you get a link like `https://paramvah-billing.vercel.app`.
4. Open it, click **Sign in**, and use the email and password from step 1.6.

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

## Updating from Phase 1 to Phase 2

1. In Supabase, open **SQL Editor → New query**, paste [`supabase/migrations/0002_documents.sql`](supabase/migrations/0002_documents.sql) and click **Run**.
2. Replace the project files with this version and push to GitHub:
   ```bash
   git add .
   git commit -m "Phase 2"
   git push
   ```
   Vercel redeploys automatically.

## Phase 2: what to test

1. **Items.** Add a few work items you quote often, each with a unit, rate, SAC and GST rate. Edit one, archive it, then turn on **Show archived** and restore it.
2. **Customers.** Add one customer in Karnataka and one in another state, such as Kerala. A GSTIN fills in the state by itself, and an invalid GSTIN is refused.
3. **New quotation.**
   - Pick a customer and type in the description box to pick items. Choosing an item fills in its unit, rate, SAC and GST.
   - Drag rows to reorder them, and try the duplicate and delete buttons.
   - Watch the live preview. On laptop screens it's folded away; click **Show live preview** at the right edge.
   - Leave the page and come back from **Drafts** on the dashboard. Your draft should still be there.
4. **Issue it.** Click **Save & issue**, check the summary and confirm. You should get `QT/26-27/0001` and a downloadable PDF without the PREVIEW watermark.
5. **Invoice to the other state.** It should show IGST instead of CGST and SGST. Mix 5% and 18% items to see the tax split by rate.
6. **Long list.** Add about 120 rows; **+5 rows** helps. Check that typing stays quick, press **Refresh** on the preview, issue it, and check every page of the PDF. The header should repeat and the pages should read "Page x of y".
7. **Mistakes are caught.** Try issuing with no customer, a quantity of `12a`, or a due date before the invoice date. You should get a clear list of what to fix, and nothing is saved.
8. **Numbers.** Issue two invoices in a row. They should be `0001` and `0002` with no gaps. Numbering restarts automatically on 1 April.
9. **Phone.** Make a quotation on your phone. Each row becomes a card, and you switch between **Edit** and **Preview** at the top.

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
| Numbering | `issue_document()` locks the series' counter row, takes the next number and inserts the document in **one transaction**, so a failed save uses no number. A unique `(owner, type, fy, seq)` constraint backs it up. Tested with 25 simultaneous saves, which gave 25 unique numbers with no gaps. Financial year runs April to March |
| Saving | The record (with a full snapshot of values, layout, settings and letterhead) is committed first. The PDF is then built from that snapshot and attached once. If the upload fails, the document is still complete and **Make PDF** rebuilds the identical file |
| Immutability | Trigger blocks deletes and edits to issued documents; storage has no update or delete policy |
| PDFs | `@react-pdf/renderer` lays out the content inside the margins; `pdf-lib` places your letterhead PDF under every page. Runs in the browser, so the preview and the saved PDF match exactly |
| Previews | `pdfjs-dist` draws pages to canvas (works on phones) |
| Demo | Same UI and logic, with a browser-only store (`src/lib/store/demo.ts`) |

```
src/
  app/            routes: / (landing), /login, /app/*, /demo/*
  components/     Shell, pages, PDF preview & margin editor, UI controls
  lib/            money, dates, GST, numbering, settings, layout (columns/formulas), document (totals, GST, print model),
                  records (customers/items), pdf/, store/ (live + demo), supabase/
supabase/migrations/0001_init.sql        database schema & security
supabase/migrations/0002_documents.sql   issue_document(): numbering + save in one transaction
tests/            unit tests (npm test)
```
