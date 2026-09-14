'use client';

import React, { useState, useEffect } from 'react';

export default function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > 400);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <button
      onClick={scrollToTop}
      aria-label="Back to top"
      className={`fixed bottom-8 right-8 z-40 w-12 h-12 bg-primary text-white rounded-full shadow-lg flex items-center justify-center hover:bg-secondary transition-all duration-300 cursor-pointer ${
        // `invisible`（visibility:hidden）不只是视觉隐藏——它会把按钮移出 Tab 序列。
        // 此前只有 opacity-0 + pointer-events-none：鼠标点不到，但键盘 Tab 仍会停在这个
        // 看不见的按钮上，读屏也会念出它。visibility 在 transition-all 下是"端点可见则
        // 全程可见"的插值，所以淡出动画不会被截断。
        visible ? 'opacity-100 translate-y-0 visible' : 'opacity-0 translate-y-4 pointer-events-none invisible'
      }`}
      tabIndex={visible ? 0 : -1}
    >
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
      </svg>
    </button>
  );
}
