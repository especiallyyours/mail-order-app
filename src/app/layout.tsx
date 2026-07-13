import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Poppins,
  IBM_Plex_Mono,
  Cinzel,
} from "next/font/google";
import { NavigationProgress } from "@/components/shell/NavigationProgress";
import "./globals.css";

// Cinzel is a Trajan-style Roman-capitals face that matches the
// "Especially Yours" engraved wordmark — used for the logo only.
const cinzel = Cinzel({
  variable: "--font-cinzel",
  weight: ["500", "600"],
  subsets: ["latin"],
  display: "swap",
});

// Poppins is the primary UI typeface — used for both headings and body
// text across the tool.
const poppins = Poppins({
  variable: "--font-poppins",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Especially Yours — Mail Order Desk",
  description: "Internal mail order management — upload, track, and process mail orders end to end.",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${cinzel.variable} ${poppins.variable} ${plexMono.variable} h-full`}
    >
      <body className="min-h-full">
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
