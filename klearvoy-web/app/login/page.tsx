
'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth';
import { apiClient } from '@/lib/api';

const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { login } = useAuth();
  
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [errors, setErrors] = useState<{ email?: string; password?: string; general?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name as keyof typeof errors]) {
      setErrors(prev => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const newErrors: typeof errors = {};
    if (!formData.email) {
      newErrors.email = t('auth.emailRequired');
    }
    if (!formData.password) {
      newErrors.password = t('auth.passwordRequired');
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await apiClient.login(formData);
      
      if (response.success && response.data) {
        login(response.data.accessToken, response.data.user);
        const redirectPath = response.data.user.role === 'ADMIN' ? '/admin' : '/';
        router.push(redirectPath);
      }
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : t('auth.loginFailed') });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex">
      <div className="hidden lg:flex lg:w-1/2 relative">
        <Image
          src="/assets/images/hero/home-banner-bg.png"
          alt="Login"
          fill
          className="object-cover"
          priority
        />
        <div className="absolute inset-0 bg-primary/80 flex items-center justify-center p-12">
          <div className="text-white text-center">
            <h1 className="text-5xl font-heading mb-4">KLEARVOY</h1>
            <p className="text-xl opacity-90">{t('auth.loginSubtitle')}</p>
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="text-3xl font-heading text-primary mb-2">{t('auth.loginTitle')}</h2>
            <p className="text-secondary">{t('auth.loginDescription')}</p>
          </div>

          {errors.general && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-800 rounded">
              {errors.general}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-primary mb-2">
                {t('auth.email')} <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className={`w-full px-4 py-3 bg-white border ${
                  errors.email ? 'border-red-500' : 'border-border'
                } focus:border-accent-dark focus:outline-none transition-smooth`}
                placeholder={t('auth.emailPlaceholder')}
              />
              {errors.email && <p className="mt-1 text-sm text-red-500">{errors.email}</p>}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-primary mb-2">
                {t('auth.password')} <span className="text-red-500">*</span>
              </label>
              <input
                type="password"
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                className={`w-full px-4 py-3 bg-white border ${
                  errors.password ? 'border-red-500' : 'border-border'
                } focus:border-accent-dark focus:outline-none transition-smooth`}
                placeholder={t('auth.passwordPlaceholder')}
              />
              {errors.password && <p className="mt-1 text-sm text-red-500">{errors.password}</p>}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-4 text-sm font-medium tracking-wider transition-smooth cursor-pointer ${
                isSubmitting
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-primary text-white hover:bg-secondary'
              }`}
            >
              {isSubmitting ? t('auth.loggingIn') : t('auth.loginButton')}
            </button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-secondary">
              {t('auth.noAccount')}{' '}
              <Link href="/register" className="text-accent-dark hover:underline font-medium">
                {t('auth.registerNow')}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
