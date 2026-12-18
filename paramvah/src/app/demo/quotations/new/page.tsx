import { DocumentEditor } from "@/components/editor/DocumentEditor";

export const metadata = { title: "New Quotation" };
export default function Page() {
  return <DocumentEditor docType="quotation" />;
}
