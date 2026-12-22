import "./globals.css";
import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { StatusBarSync } from "@/components/shared/StatusBarSync";
import { NIGHT_BOOT_SCRIPT } from "@/lib/night/night";

export const metadata: Metadata = {
  title: "Baby Day Planner",
  description: "What happens next, and how did the latest bottle/nap change today?",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f0e9db", // matches --color-bg token
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: NIGHT_BOOT_SCRIPT }} />
        <AuthProvider>{children}</AuthProvider>
        <StatusBarSync />
      </body>
    </html>
  );
}
