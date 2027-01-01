import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

const publicUrl = process.env.PUBLIC_URL?.replace(/\/$/, "") || "https://zero-rdbn.onrender.com";

export const metadata: Metadata = {
  metadataBase: new URL(publicUrl),
  title: {
    default: "PROOF — Don’t trust the hype. Verify the token.",
    template: "%s · PROOF",
  },
  description:
    "Evidence-backed onchain token intelligence, contract security inspection, holder concentration, liquidity analysis, and real-time Telegram alerts for Robinhood Chain.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "PROOF",
    title: "PROOF — Don’t trust the hype. Verify the token.",
    description:
      "Evidence-backed onchain token intelligence and safety analysis for Robinhood Chain.",
    images: [{ url: "/brand/og-image.png", width: 1200, height: 630, alt: "PROOF — Robinhood Chain Token Intelligence" }],
  },
  twitter: {
    card: "summary_large_image",
    site: "@futurelaunchxyz",
    creator: "@futurelaunchxyz",
    title: "PROOF — Don’t trust the hype. Verify the token.",
    description:
      "Evidence-backed onchain token intelligence and safety analysis for Robinhood Chain.",
    images: ["/brand/og-image.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#050506] text-white antialiased">
        <Providers>
          <div className="flex min-h-screen flex-col">
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
          </div>
        </Providers>
      </body>
    </html>
  );
}
