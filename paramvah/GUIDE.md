# Setup, deployment and backup guide

This guide covers everything needed to run the app for real: first-time setup, going live, keeping it running, backups, and what to do when something goes wrong. No terminal is needed for any of it.

The app uses two services, both with free plans:

| Service | What it does | Where |
|---|---|---|
| **Vercel** | Hosts the website and its small server functions | vercel.com |
| **Supabase** | Database, sign-in, and file storage (PDFs, letterheads, logos) | supabase.com |

Code lives on **GitHub**. Vercel rebuilds the site automatically whenever the code on GitHub changes.

---

## 1. First-time setup

> Already running Paramvah from the earlier phases? Skip to [section 5, Updating](#5-updating). You only need the new steps there.

### 1.1 Supabase

1. Go to <https://supabase.com/dashboard> → **New project**.
   - **Region:** *South Asia (Mumbai)*, so data stays close to your users.
   - **Database password:** create a strong one and save it in your password manager. The app doesn't use it, but you'll need it if you ever contact Supabase support.
2. Wait about two minutes for the project to start.
3. **Create the database.** Open **SQL Editor → New query**. For each file below, in this order, open it from the `supabase/migrations` folder, copy all of it, paste it into the editor and click **Run**. Each one should finish with *Success*.
   1. `0001_init.sql`
   2. `0002_documents.sql`
   3. `0003_layouts.sql`
   4. `0004_history_payments.sql`
   5. `0005_workspaces.sql`
   6. `0006_credit_notes.sql`
   7. `0007_sharing_privacy_admin.sql`

   Every file is safe to run again. If one fails, read the red message, fix the cause, and run that same file again.
4. **Sign-in settings.** Go to **Authentication → Sign In / Providers**:
   - **Email:** on.
   - **Allow new users to sign up:** on.
   - **Confirm email:** on.
5. **Copy your keys.** Go to **Project Settings → API Keys** and copy:
   - the **Project URL** (`https://xxxx.supabase.co`);
   - the **Publishable key** (`sb_publishable_…`);
   - a **Secret key** (`sb_secret_…`). If none exists, click **Create secret key** and name it `vercel`.

   **Keep the secret key secret.** It can read and change everything in the database. Put it only in Vercel's settings, as shown below. Never paste it into code, chat, email or a `NEXT_PUBLIC_` setting.

### 1.2 GitHub

1. Create a new repository, Private or Public, **without** a README.
2. On the empty repository page, click **uploading an existing file**.
3. Drag in everything from the project folder except `node_modules` and `.next`, then click **Commit changes**.

### 1.3 Vercel

1. Go to <https://vercel.com/new> and **Import** the GitHub repository. Vercel detects Next.js by itself.
2. Before clicking Deploy, open **Environment Variables** and add these:

   | Name | Value | Needed? |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL | Yes |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key | Yes |
   | `SUPABASE_SECRET_KEY` | Secret key | Yes. Needed for share links, deleting workspaces and accounts, and making missing PDFs |
   | `NEXT_PUBLIC_APP_NAME` | Your product's name | Optional (default "Billing Studio") |
   | `NEXT_PUBLIC_SUPPORT_EMAIL` | Where users can reach you | Recommended |
   | `NEXT_PUBLIC_LEGAL_NAME` | Your business's legal name | Recommended. Fills in the Privacy and Terms pages |
   | `NEXT_PUBLIC_LEGAL_ADDRESS` | Your registered address | Recommended |
   | `NEXT_PUBLIC_GRIEVANCE_OFFICER` | Name of the person who handles complaints | Recommended. Required under India's DPDP law |

3. Click **Deploy**. After about a minute you get an address like `https://your-app.vercel.app`.
4. **Tell Supabase your address.** In Supabase, go to **Authentication → URL Configuration**:
   - **Site URL:** `https://your-app.vercel.app`
   - **Redirect URLs:** add `https://your-app.vercel.app/**`

   Without this step, sign-up confirmation and password-reset emails open the wrong page.

> Whenever you change an environment variable in Vercel, go to **Deployments → ⋯ (on the latest) → Redeploy** so the change takes effect.

### 1.4 Your own account and admin access

1. Open your site, click **Create your workspace**, sign up, confirm your email and complete the setup wizard.
2. Make yourself the **site admin**. In Supabase **SQL Editor**, run the query below with your email:
   ```sql
   insert into public.platform_admins (user_id)
   select id from auth.users where email = 'you@example.com'
   on conflict do nothing;
   ```
   Reload the app. **Admin console** now appears at the bottom of the menu.

### 1.5 Email sending (before you invite the public)

Supabase's built-in email sender is for testing only. It sends just a few emails an hour, so sign-ups and password resets will start failing once real users arrive.

Before launch:
1. Get SMTP details from any email provider you already use. Many business email plans include SMTP.
2. Enter them in **Supabase → Authentication → Emails → SMTP Settings**.
3. In **Authentication → Emails → Templates**, you can also replace "Supabase" with your product name.

### 1.6 Your own domain (optional)

In **Vercel → Project → Settings → Domains**, add your domain and follow the DNS instructions. Afterwards, update the **Site URL** and **Redirect URLs** in Supabase (step 1.3.4) to the new domain.

---

## 2. Keeping it running

### The project pausing

On Supabase's free plan, a project pauses after about a week without database activity. This app guards against that with a **daily keep-alive**: `vercel.json` tells Vercel to call `/api/health` once a day, and that call runs one tiny database query.

- **Check it's working:** in Vercel, open **Project → Settings → Cron Jobs**. `/api/health` should be listed. You can also open `https://your-app.vercel.app/api/health` in a browser; it should show `"ok":true`.
- **If the project pauses anyway:** open the Supabase dashboard, select the project and click **Resume project**. Your data is kept.
- **Paid plans:** projects on Supabase Pro are never paused.

### Free-plan limits to watch

The **Admin console** shows file storage used against the free plan's 1 GB.

| Limit (free plans) | What happens near it |
|---|---|
| Supabase database 500 MB | Plenty for tens of thousands of documents. The big items are PDFs, and those are stored as files, not in the database. |
| Supabase file storage 1 GB | At roughly 40–100 KB per PDF, that's about 10,000–25,000 documents. Upgrade to Supabase Pro when you get close. |
| Vercel Hobby is for **non-commercial** use | Once you charge customers, move the project to Vercel Pro. Your separate subscription plan will cover this. |

### Weekly two-minute check

1. Open the **Admin console**. Check the sign-ups, document counts and storage.
2. Open `/api/health` and confirm it says `"ok":true`.
3. Read any emails from Supabase or Vercel, such as usage warnings or pause notices.

---

## 3. Backups

**Supabase's free plan has no automatic backups.** Set up at least the first layer below now.

### Layer 1: workspace exports (every business, monthly)

In the app, a workspace owner or admin goes to **Settings → Data & privacy → Download export**. It produces one ZIP file containing:

- `documents.csv`: the full sales register, with the GST split and balances;
- `gst-by-rate.csv`: GST by rate for every invoice and credit note, ready for GSTR-1 and GSTR-3B;
- `customers.csv`, `items.csv` and `payments.csv`;
- `data.json`: everything in full detail;
- `pdfs/`: every issued document;
- `letterheads/`: the letterhead files.

**Do this monthly** and keep the files in two places, for example your computer and a cloud drive. Tell your users to do the same; it's also handy for their accountant. GST law requires businesses to keep records for several years.

### Layer 2: the whole site (you, as operator)

Pick one:

- **Upgrade to Supabase Pro** when you have paying customers. It includes daily backups kept for 7 days, and the project never pauses. This is the simplest option and the one recommended once there's revenue.
- **On the free plan:** in Supabase **Table Editor**, open each table (`organizations`, `memberships`, `documents`, `payments`, `customers`, `items`, `settings`, `letterheads`, `layouts`) and use **Export → CSV**. Do this monthly. Workspace exports (Layer 1) also contain the PDFs.

### Restoring

- **One deleted document:** not needed. Issued documents can't be deleted, only cancelled.
- **A workspace owner deleted their workspace by mistake:** deletion is permanent. Their latest export holds all their records and PDFs, and re-entering is a manual job, so remind owners to export before deleting. The app shows that warning too.
- **The whole project is lost or damaged:** on Supabase Pro, use **Database → Backups → Restore**. On the free plan, rebuild with section 1 and reload the table CSVs through **Table Editor → Import**.

---

## 4. Running the platform

### Admin console (`/admin`)

The console shows totals per workspace (members, document count, amount invoiced, last activity) without opening anyone's documents. From it you can:

- **Suspend** a workspace, for example for abuse or non-payment once subscriptions exist. Its members see a notice with your reason and your support email. Nothing is deleted.
- **Restore** a suspended workspace in one click.

### Privacy and legal

- The **Privacy notice** (`/privacy`) and **Terms** (`/terms`) are complete templates written for India's DPDP Act and Rules.
  - They fill in automatically from the `NEXT_PUBLIC_LEGAL_*` settings. Until those are set, the pages show a "template" notice.
  - **Have a lawyer review them before you take paying customers.**
  - Most DPDP Rules obligations apply from 13 May 2027, including the standalone privacy notice, grievance handling within 90 days, and breach reporting. The app already supports them.
- **User requests:**
  - Users can export and delete their own data in **Settings → Data & privacy**.
  - If someone emails asking for deletion and can't do it themselves, check who they are first, then delete their account in **Supabase → Authentication → Users**. A team member's documents stay with their workspace.
- **Data breach:** if you suspect one, immediately rotate the secret key (**Supabase → API Keys**: create a new one, put it in Vercel, redeploy, then delete the old one). Then notify affected users and the Data Protection Board as required.

### Security checklist

- [ ] `SUPABASE_SECRET_KEY` exists only in Vercel's environment variables, never in code and never with a `NEXT_PUBLIC_` prefix.
- [ ] Supabase **Confirm email** is on.
- [ ] Your own SMTP is set up (section 1.5).
- [ ] Only you are in `platform_admins`.
- [ ] You turn on two-factor sign-in for your GitHub, Vercel and Supabase accounts.

---

## 5. Updating

Each update arrives as a **changes-only zip**, plus a SQL file when the database changes.

1. **Database first.** If the update includes a new file in `supabase/migrations/`, run it in **Supabase → SQL Editor**.
2. **Then the code.**
   1. Unzip the update. On GitHub, open your repository and click **Add file → Upload files**.
   2. Drag in everything inside the unzipped folder.
   3. Click **Commit directly to the main branch → Commit changes**.
3. Vercel rebuilds by itself in about a minute. Watch **Vercel → Deployments**; the latest should turn **Ready**.

**If a deployment fails:**
1. Click it to read the error.
2. Meanwhile, keep the site running: on the previous Ready deployment, click **⋯ → Promote to Production**.

---

## 6. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Sign-up email link opens a "localhost" or wrong page | Site URL not set | Section 1.3, step 4 |
| "Email rate limit exceeded" | Built-in email sender | Section 1.5 |
| Shared links say "Not available right now" | `SUPABASE_SECRET_KEY` missing | Add it in Vercel and redeploy |
| Whole app says it can't reach the server | Supabase project paused | Supabase dashboard → **Resume project** |
| "column … does not exist" after an update | Code updated before the SQL | Run the update's SQL file |
| Invoice PDF missing in History | Upload failed when it was issued | Open the document and click Download; it's made again. A shared link also makes it |
| Workspace shows "suspended" | You or another admin suspended it | **Admin console → Restore** |
| `/api/health` shows `"ok":false` | Wrong keys, or project paused | Check environment variables, then resume the project |
