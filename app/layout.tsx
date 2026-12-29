import type { Metadata } from "next";
import "./globals.css";
import "./theme-dark.css";
import { StoreProvider } from "@/lib/store";
import AutoLabels from "@/components/AutoLabels";

/*
 * BROWSER TAB ICON
 * To change it: put the new picture in the "public" folder, write its file name below,
 * and add 1 to TAB_ICON_VERSION (browsers keep the old icon until the version changes).
 * PNG, SVG or ICO all work. app/apple-icon.png is the iPhone home-screen icon.
 */
const TAB_ICON = "icon_orange.svg";
const TAB_ICON_VERSION = 1;

const ICON_TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  ico: "image/x-icon",
  jpg: "image/jpeg",
};

export const metadata: Metadata = {
  title: "Warehouse ERP",
  description: "Grocery, Bright Idea & Raw Material warehouse management",
  icons: {
    icon: {
      url: `/${TAB_ICON}?v=${TAB_ICON_VERSION}`,
      type: ICON_TYPES[TAB_ICON.split(".").pop()!.toLowerCase()] ?? "image/png",
    },
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* the app draws its own dark theme: browsers must not darken the light one themselves */}
        <meta name="color-scheme" content="light dark" />
        {/* theme and row density before first paint, so there's no flash.
            No choice saved (or "system"): follow the computer's light / dark setting. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var d=JSON.parse(localStorage.getItem("erp-display-v1")||"{}");var c=document.documentElement.classList;var t=d.theme==="light"||d.theme==="dark"?d.theme:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");if(t==="dark")c.add("dark");if(d.density==="compact")c.add("density-compact")}catch(e){}`,
          }}
        />
      </head>
      <body>
        <StoreProvider>{children}</StoreProvider>
        <AutoLabels />
      </body>
    </html>
  );
}
