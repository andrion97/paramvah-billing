import Link from "next/link";
import { APP_NAME } from "@/lib/brand";

export const metadata = { title: "Privacy Policy" };

/** DRAFT placeholder — replace with text reviewed by a lawyer before launch (done properly in Foundation part 3). */
export default function Page() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-[15px] leading-relaxed">
      <Link href="/" className="text-[13px] font-semibold text-[#1F4E9C]">← {APP_NAME}</Link>
      <h1 className="mt-4 text-2xl font-bold">Privacy Policy</h1>
      <p className="mt-3 rounded-lg bg-[#fff8e8] p-3 text-[13px] text-[#6b4500]">Draft — this page will be replaced with the final, lawyer-reviewed text before launch.</p>
      <p className="mt-4">We store your account email and the business records you enter (your details, customers, items, documents and payments) only to provide the service. We do not sell your data. You can ask us to export or delete your data at any time.</p>
    </main>
  );
}
