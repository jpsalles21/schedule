import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Manrope } from "next/font/google";
import { TRPCProvider } from "@/lib/trpc";
import { ServiceWorker } from "@schedule/agenda/pwa";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const mono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

const clock = Manrope({
  subsets: ["latin"],
  weight: ["200", "400"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Agenda · Admin",
  applicationName: "Agenda Admin",
  appleWebApp: { capable: true, title: "Agenda Admin", statusBarStyle: "black" },
  icons: {
    icon: [
      { url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = { themeColor: "#1e1e1e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${clock.variable}`}>
      <body>
        <TRPCProvider>{children}</TRPCProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
