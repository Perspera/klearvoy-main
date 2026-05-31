declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

type GtagEvent = {
  action: string;
  category: string;
  label?: string;
  value?: number;
};

/**
 * Send a Google Analytics event.
 * Falls back gracefully if GA is not loaded.
 */
export function trackEvent({ action, category, label, value }: GtagEvent) {
  if (typeof window !== 'undefined' && window.gtag) {
    window.gtag('event', action, {
      event_category: category,
      event_label: label,
      value,
    });
  }
}

/**
 * Track a page view (useful for SPA navigations).
 */
export function trackPageView(url: string) {
  if (typeof window !== 'undefined' && window.gtag) {
    window.gtag('config', process.env.NEXT_PUBLIC_GA_ID || '', {
      page_path: url,
    });
  }
}
