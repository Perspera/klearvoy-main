'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import BackToTop from '../components/BackToTop';

const standalonePaths = ['/admin', '/login', '/register'];

interface ClientLayoutProps {
  children: React.ReactNode;
}

export default function ClientLayout({ children }: ClientLayoutProps) {
  const pathname = usePathname();
  const isStandalone = standalonePaths.some((p) => pathname?.startsWith(p));

  return (
    <>
      {!isStandalone && <Navbar />}
      <main id="main-content">{children}</main>
      {!isStandalone && <Footer />}
      <BackToTop />
    </>
  );
}
