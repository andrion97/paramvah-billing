import { LegalPage } from "@/components/LegalPage";
import { APP_NAME } from "@/lib/brand";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Terms of use" };

export default function Page() {
  const o = LEGAL.operator;
  return (
    <LegalPage title="Terms of use">
      <p>These terms are an agreement between you (and the business you sign up for) and {o}, which runs {APP_NAME}. By creating an account you accept them.</p>

      <h2>The service</h2>
      <p>{APP_NAME} helps you make quotations, invoices and credit notes, keep customer and item lists, record payments, and share documents. We aim to keep it available and correct, but it is provided “as is”, and features may change.</p>

      <h2>Your responsibilities</h2>
      <ul>
        <li>Keep your password safe and tell us if you think your account has been misused. You&apos;re responsible for what happens in your account and for the people you invite to your workspace.</li>
        <li>The content of your documents is yours and your responsibility: rates, GST rates, HSN/SAC codes, place of supply, and whether a document meets the GST rules that apply to you. {APP_NAME} calculates from what you enter and follows common GST formats, but it is not tax or legal advice — check with your accountant.</li>
        <li>If you are required to issue e-invoices through the GST Invoice Registration Portal (based on your turnover), you must still do so; {APP_NAME} does not file returns or generate IRNs.</li>
        <li>Only enter other people&apos;s personal data (for example, your customers&apos;) that you are allowed to use, and use the service lawfully. No spam, fraud, fake invoices, or attempts to break into other workspaces.</li>
        <li>Keep your own copies: download an export regularly. GST law requires you to keep records for several years.</li>
      </ul>

      <h2>Your data</h2>
      <p>You own everything you put into your workspace. You give us permission to store and process it only to run the service for you, as described in the <a className="font-semibold text-[#1F4E9C]" href="/privacy">Privacy notice</a>. You can export it or delete it at any time.</p>

      <h2>Fees</h2>
      <p>The service is currently free to use. If we introduce paid plans, we&apos;ll tell you in advance, and you can export your data and leave if you don&apos;t want to continue.</p>

      <h2>Suspension and closing accounts</h2>
      <p>We may suspend a workspace that breaks these terms, puts others at risk, or is used unlawfully; where we reasonably can, we&apos;ll tell you first and give you a chance to fix it. Suspension doesn&apos;t delete your data. You can stop using the service and delete your account or workspace at any time.</p>

      <h2>Limits of liability</h2>
      <p>To the extent the law allows, we are not liable for indirect losses (such as lost profits or tax penalties), and our total liability is limited to the fees you paid us in the 12 months before the claim (or ₹1,000 if the service was free). Nothing here limits liability that can&apos;t be limited by law.</p>

      <h2>Law and disputes</h2>
      <p>These terms are governed by the laws of India. We&apos;ll first try to resolve any dispute informally — write to {LEGAL.email}. Courts at [your city] have jurisdiction.</p>

      <h2>Changes</h2>
      <p>We may update these terms. If a change matters, we&apos;ll tell you before it takes effect; continuing to use the service after that means you accept it.</p>
    </LegalPage>
  );
}
