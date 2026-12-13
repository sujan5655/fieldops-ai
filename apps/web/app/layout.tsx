import type { Metadata } from "next";
import ReduxProvider from "@/components/providers/ReduxProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "FieldOps AI",
  description: "Field Service Management Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <ReduxProvider>{children}</ReduxProvider>
      </body>
    </html>
  );
}
