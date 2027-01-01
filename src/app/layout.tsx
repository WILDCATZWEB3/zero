import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

const publicUrl = process.env.PUBLIC_URL?.replace(/\/$/, "") || "https://zero-rdbn.onrender.com";

export const metadata: Metadata = {
  metadataBase: new URL(publicUrl),
  title: {
    default: "zero — Don’t trust the hype. Verify the token.",
    template: "%s · zero",
  },
  description:
    "Evidence-backed onchain token intelligence, mint and freeze authority inspection, Token-2022 extension checks, holder concentration, liquidity depth, and Telegram alerts for Solana.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "zero",
    title: "zero — Don’t trust the hype. Verify the token.",
    description:
      "Paste any Solana SPL or Token-2022 mint address for verifiable security findings, holder concentration, liquidity pools, and live alerts.",
    images: [{ url: "/brand/og-image.png", width: 1200, height: 630, alt: "zero — Solana Token Intelligence" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "zero — Don’t trust the hype. Verify the token.",
    description:
      "Paste any Solana SPL or Token-2022 mint address for verifiable security findings, holder concentration, and live alerts.",
    images: ["/brand/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#050506] text-[#f4f4f5] antialiased selection:bg-white selection:text-black">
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
