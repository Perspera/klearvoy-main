import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Page Not Found',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center px-6">
        <h1 className="text-8xl md:text-9xl font-heading font-bold text-primary/10 select-none">
          404
        </h1>
        <div className="-mt-12 mb-8">
          <h2 className="text-2xl md:text-3xl font-heading font-bold text-primary mb-4">
            Page Not Found
          </h2>
          <p className="text-secondary max-w-md mx-auto mb-8">
            The page you are looking for doesn&apos;t exist or has been moved.
            Let&apos;s get you back on track.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/"
              className="inline-flex items-center bg-primary text-white px-8 py-3 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full"
            >
              Back to Home
            </Link>
            <Link
              href="/products"
              className="inline-flex items-center border-2 border-primary text-primary px-8 py-3 text-sm font-semibold tracking-wider hover:bg-primary hover:text-white transition-all duration-300 cursor-pointer rounded-full"
            >
              Browse Products
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
