import { DocumentEditor } from "@/components/editor/DocumentEditor";

export const metadata = { title: "New Invoice" };
export default function Page() {
  return <DocumentEditor docType="invoice" />;
}
