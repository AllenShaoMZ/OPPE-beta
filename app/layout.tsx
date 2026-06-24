import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./components/Providers";
import { ToastProvider } from "./components/Toast";
import { ErrorGuard } from "./error-guard";

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: "OPPE",
  description: "One Person can Product Everything",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh">
      <body className={`${inter.className} antialiased`}>
        <Providers>
          <ToastProvider>
            <ErrorGuard>{children}</ErrorGuard>
          </ToastProvider>
        </Providers>
      </body>
    </html>
  );
}
