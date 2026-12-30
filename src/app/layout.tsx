import type { Metadata } from "next";
import { Toaster } from "./components/ui/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "Management Bumi Mas",
  description:
    "Pengingat biaya rumah, pencatatan aset, sewa, dan bagi hasil aset waris.",
};

const themeScript = `(function(){try{var t=localStorage.getItem("theme");var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
