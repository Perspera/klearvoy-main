import React from 'react';
import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '../components/Providers';
import ClientLayout from '../components/ClientLayout';

export const metadata: Metadata = {
  title: 'Klearvoy | Professional Hardware Furniture Solutions',
  description: 'Durable, functional, and aesthetic hardware furniture solutions for commercial and residential spaces.',
  keywords: ['hardware furniture', 'office furniture', 'wardrobe hardware', 'furniture solutions'],
  authors: [{ name: 'Klearvoy' }],
  viewport: 'width=device-width, initial-scale=1',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <ClientLayout>{children}</ClientLayout>
        </Providers>
      </body>
    </html>
  );
}
