import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { ChatbotContextProvider } from "@/components/chatbot/ChatbotContextProvider";
import { ChatbotWidget } from "@/components/chatbot/ChatbotWidget";

export const metadata: Metadata = {
  applicationName: "SURE SAVINGS",
  title: "SURE SAVINGS | Smart Income Buffer",
  description:
    "Goal-based financial planning, dynamic 70% surplus daily targets, isolated emergency reserves, protected commitments, and receivables tracking.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-48x48.png", sizes: "48x48", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#292F21",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f7f7f5] text-[#1e1e1c] antialiased">
        <a
          href="#main-content"
          className="visually-hidden fixed left-3 top-3 z-[9999] rounded-full bg-[#1e1e1c] px-4 py-2 text-xs font-medium text-white shadow-lg"
        >
          Skip to main content
        </a>
        <QueryProvider>
          <LocaleProvider>
            <ChatbotContextProvider>
              {children}
              <ChatbotWidget />
            </ChatbotContextProvider>
          </LocaleProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
