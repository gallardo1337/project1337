import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import BetaAnalyticsTracker from "./beta/BetaAnalyticsTracker";

export const viewport = {
  colorScheme: "dark",
  themeColor: "#070707",
};

export const metadata = {
  title: {
    default: "1337 Library",
    template: "%s",
  },
  description: "Eigene Film-Bibliothek mit Tags, Actors und Supabase",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
};

export default function RootLayout({ children }) {
  return (
    <html lang="de">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}<Analytics /><BetaAnalyticsTracker /></body>
    </html>
  );
}
