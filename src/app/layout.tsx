import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Navigation } from "@/components/navigation";

export const metadata: Metadata = {
  title: "PassAm | AI Tutor for Nigeria",
  description: "An offline-ready AI study companion for Nigerian secondary school and university students.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PassAm",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
  width: "device-width",
  initialScale: 1,
};

import { ContentWrapper } from "@/components/content-wrapper";
import { OfflineSyncProvider } from "@/components/offline-sync-provider";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased dark"
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* Dynamic Glowing Auras */}
        <div className="aurora-bg">
          <div className="aurora-blob blob-1"></div>
          <div className="aurora-blob blob-2"></div>
          <div className="aurora-blob blob-3"></div>
        </div>

        <Navigation />
        <OfflineSyncProvider />
        {/* Main Content Area - padded to account for mobile bottom nav and desktop sidebar */}
        <ContentWrapper>
          {children}
        </ContentWrapper>
      </body>
    </html>
  );
}
