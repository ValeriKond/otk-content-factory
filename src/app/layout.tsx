import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Контент-завод · ОТК",
  description: "Производство обучающих и маркетинговых роликов ОТК",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
