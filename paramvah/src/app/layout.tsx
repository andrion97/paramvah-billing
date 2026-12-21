import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { APP_NAME } from "@/lib/brand";

const inter = localFont({
  variable: "--font-inter",
  src: [
    { path: "../../public/fonts/Inter-400Regular.ttf", weight: "400", style: "normal" },
    { path: "../../public/fonts/Inter-400Regular_Italic.ttf", weight: "400", style: "italic" },
    { path: "../../public/fonts/Inter-600SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../../public/fonts/Inter-700Bold.ttf", weight: "700", style: "normal" },
  ],
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "GST quotations and invoices on your own letterhead — built with Next.js and Supabase.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2b2b2e" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${inter.variable} h-full`}>
      <body className="min-h-full font-sans text-sm">{children}</body>
    </html>
  );
}
