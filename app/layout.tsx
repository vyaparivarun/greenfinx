import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Green Fin X: check a solar PI in a minute",
  description: "For banks and NBFCs: see whether an installer's solar PI is inflated, line by line.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
