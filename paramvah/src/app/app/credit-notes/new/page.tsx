import { DocumentEditor } from "@/components/editor/DocumentEditor";

export const metadata = { title: "Credit note" };
export default function Page() {
  return <DocumentEditor docType="credit_note" />;
}
