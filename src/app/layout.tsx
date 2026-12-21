import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Nunito, Roboto } from "next/font/google";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { LookSwitcher } from "@/components/shared/LookSwitcher";
import { LOOK_BOOT_SCRIPT } from "@/lib/look/look";

// Only two looks use a web font, so neither is preloaded.
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito", preload: false });
const roboto = Roboto({ subsets: ["latin"], variable: "--font-roboto", preload: false });

export const metadata: Metadata = {
  title: "Baby Day Planner",
  description: "What happens next, and how did the latest bottle/nap change today?",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f2ebde", // matches --color-bg token
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${nunito.variable} ${roboto.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: LOOK_BOOT_SCRIPT }} />
        <AuthProvider>{children}</AuthProvider>
        <LookSwitcher />
      </body>
    </html>
  );
}
