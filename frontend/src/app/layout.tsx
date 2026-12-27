import { NavProgress } from "@/components/ui/nav-progress";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Toaster } from "sonner";
import { brand } from "@/lib/brand";
import { env } from "@/lib/server/env";
import "./globals.css";

const manrope = localFont({ src: "../fonts/manrope-latin-wght-normal.woff2", variable: "--font-manrope", weight: "200 800", display: "swap" });
const inter = localFont({
  src: "../fonts/inter-latin-wght-normal.woff2", variable: "--font-inter", weight: "100 900", display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const title = "Y Technologies | Customized 3D-Printed Keychains and Clickers";
  // Facebook keeps a picture by its address: raise ?v= whenever og.png changes
  return {
    metadataBase: new URL(env.siteUrl),
    title: { default: title, template: `%s | ${brand.name}` },
    description: brand.description,
    openGraph: { type: "website", siteName: brand.name, title, description: brand.description, url: "/", locale: "en_PH", images: [{ url: "/og.png?v=3", width: 2400, height: 1260, alt: "Personalized 3D-printed keychains and clickers" }] },
    twitter: { card: "summary_large_image" },
  };
}
export const viewport: Viewport = { themeColor: "#081b49", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${inter.variable}`}>
      <body>
        {children}
        <NavProgress />
        <Toaster position="bottom-center" toastOptions={{ classNames: { description: "!text-white/80", actionButton: "!bg-white !text-navy !font-semibold" }, style: { background: "#081b49", color: "#fff", border: "none", borderRadius: 8, fontFamily: "var(--font-sans)" } }} />
      </body>
    </html>
  );
}
