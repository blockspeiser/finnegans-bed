import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Finnegans Bed',
  description: 'Search Finnegans Wake',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
