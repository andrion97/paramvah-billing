import { LegalPage } from "@/components/LegalPage";
import { APP_NAME } from "@/lib/brand";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Privacy notice" };

export default function Page() {
  const o = LEGAL.operator;
  return (
    <LegalPage title="Privacy notice">
      <p>This notice explains, in plain words, what personal data {APP_NAME} (run by {o}, {LEGAL.address}) collects, why, and the choices you have. It is written to meet India&apos;s Digital Personal Data Protection Act, 2023 and the DPDP Rules, 2025.</p>

      <h2>Two kinds of data, two roles</h2>
      <ul>
        <li><b>Your account</b> (your name, email, password, which workspaces you belong to): we decide how this is used, so for it we are the <i>Data Fiduciary</i>.</li>
        <li><b>Your business records</b> (customers, items, quotations, invoices, payments, logos and letterheads you add to a workspace): your business decides what goes in and why. We only store and process it to run the service for you — we act as your <i>Data Processor</i>. If your records include your customers&apos; personal data, your business is responsible to them for it.</li>
      </ul>

      <h2>What we collect and why</h2>
      <ul>
        <li><b>Account details</b> — email and password (stored hashed, never readable by us), and when you accepted these terms. To let you sign in and to contact you about your account.</li>
        <li><b>Workspace content</b> — whatever you and your team enter. Only to show it back to you, make your PDFs, and do what you ask (share a link, export, etc.).</li>
        <li><b>Activity records</b> — an audit log of actions in a workspace (who issued, cancelled or changed what, and when). To keep your records trustworthy and help resolve disputes.</li>
        <li><b>Shared-link visits</b> — when someone opens a document link you sent, we count the visit and its time so you can see it was opened. We don&apos;t track the visitor further.</li>
        <li><b>Technical data</b> — standard server logs (IP address, browser, time) kept by our hosting providers for security and troubleshooting.</li>
      </ul>
      <p>We do <b>not</b> sell data, show ads, or use your records to train AI models. We don&apos;t use tracking or advertising cookies; the only cookies are the ones that keep you signed in.</p>

      <h2>Who else handles it</h2>
      <ul>
        <li><b>Vercel Inc.</b> — hosts the website and its servers.</li>
        <li><b>Supabase Inc.</b> — stores the database and files, and runs sign-in. The database is in the region chosen by {o} (we recommend Mumbai, India).</li>
      </ul>
      <p>These providers may process data outside India under their own safeguards. We share data with anyone else only if the law requires it.</p>

      <h2>How long we keep it</h2>
      <p>Your records stay until you delete them. A workspace owner can delete the whole workspace at any time (Settings → Data &amp; privacy), and any user can delete their own account. Deletion is permanent and takes effect immediately; copies in providers&apos; backups expire on their normal schedule. Remember that GST law requires businesses to keep invoices and accounts for several years — export your data before deleting.</p>

      <h2>Your rights</h2>
      <ul>
        <li><b>Access and correction</b> — see and edit your details in the app at any time.</li>
        <li><b>Export</b> — download everything in a workspace as one file (Settings → Data &amp; privacy).</li>
        <li><b>Erasure</b> — delete your account or your workspace yourself, or ask us.</li>
        <li><b>Withdraw consent</b> — you can stop using the service and delete your account at any time; this doesn&apos;t affect what was done before.</li>
        <li><b>Nominate</b> someone to exercise these rights if you die or become unable to — write to us.</li>
        <li><b>Complain</b> — to our grievance officer below; if you&apos;re not satisfied, you may approach the Data Protection Board of India.</li>
      </ul>
      <p>If you are a <b>customer of a business</b> that uses {APP_NAME} (for example, you received an invoice), please contact that business first — they control those records. We&apos;ll help them respond.</p>

      <h2>Security</h2>
      <p>Data is encrypted in transit (HTTPS) and at rest by our providers. Each workspace is walled off from every other one by database rules, and team roles limit who can do what. Shared links are long random codes that expire and can be turned off. If a breach affecting your personal data happens, we will tell you and the Data Protection Board as the law requires.</p>

      <h2>Children</h2>
      <p>{APP_NAME} is a business tool for adults. You must be 18 or older to create an account.</p>

      <h2>Grievance officer and contact</h2>
      <p>{LEGAL.grievanceOfficer}<br />{o}, {LEGAL.address}<br />Email: {LEGAL.email}</p>
      <p>We acknowledge complaints promptly and resolve them within 90 days at the latest.</p>

      <h2>Changes</h2>
      <p>If we change this notice in a way that matters, we&apos;ll tell you in the app or by email before it takes effect.</p>
    </LegalPage>
  );
}
