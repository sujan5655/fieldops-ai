import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: { default: "FieldOps AI — field service management", template: "%s · FieldOps AI" },
  description: "Run service requests, dispatch, field work, invoicing and payments for your service business from one place.",
};

export const viewport: Viewport = { themeColor: "#102a2e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
