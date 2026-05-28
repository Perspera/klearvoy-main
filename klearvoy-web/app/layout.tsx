import React from 'react';
import type { Metadata } from 'next';
import { usePathname } from 'next/navigation';
import './globals.css';
import { Providers } from '../components/Providers';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';

export const metadata: Metadata = {
  title: 'Klearvoy | Professional Hardware Furniture Solutions',
  description: 'Durable, functional, and aesthetic hardware furniture solutions for commercial and residential spaces.',
  keywords: ['hardware furniture', 'office furniture', 'wardrobe hardware', 'furniture solutions'],
  authors: [{ name: 'Klearvoy' }],
  viewport: 'width=device-width, initial-scale=1',
};

function LayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminPage = pathname?.startsWith('/admin');

  return (
    <>
      {!isAdminPage && <Navbar />}
      <main>{children}</main>
      {!isAdminPage && <Footer />}
    </>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <LayoutContent>{children}</LayoutContent>
        </Providers>
      </body>
    </html>
  );
}