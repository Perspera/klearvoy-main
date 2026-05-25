
'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth';
import { apiClient } from '@/lib/api';

const RegisterPage: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { login } = useAuth();
  
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    company: '',
  });
  const [errors, setErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    phone?: string;
    company?: string;
    general?: string;
  }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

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
    if (!formData.name) {
      newErrors.name = t('auth.nameRequired');
    }
    if (!formData.email) {
      newErrors.email = t('auth.emailRequired');
    }
    if (!formData.password || formData.password.length < 6) {
      newErrors.password = t('auth.passwordTooShort');
    }
    if (!formData.phone) {
      newErrors.phone = t('auth.phoneRequired');
    }
    if (!formData.company) {
      newErrors.company = t('auth.companyRequired');
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const registerResponse = await apiClient.register(formData);
      
      if (registerResponse.success) {
        setIsSuccess(true);
        setTimeout(() => {
          router.push('/login');
        }, 2000);
      }
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : t('auth.registerFailed') });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center">
          <div className="text-green-600 text-6xl mb-4">✓</div>
          <h2 className="text-2xl font-heading text-primary mb-2">{t('auth.registerSuccessTitle')}</h2>
          <p className="text-secondary mb-6">{t('auth.registerSuccessMessage')}</p>
          <p className="text-accent-dark">{t('auth.redirectingToLogin')}...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="text-3xl font-heading text-primary mb-2">{t('auth.registerTitle')}</h2>
            <p className="text-secondary">{t('auth.registerDescription')}</p>
          </div>

          {errors.general && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-800 rounded">
              {errors.general}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-primary mb-2">
                {t('auth.name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={handleChange}
                className={`w-full px-4 py-3 bg-white border ${
                  errors.name ? 'border-red-500' : 'border-border'
                } focus:border-accent-dark focus:outline-none transition-smooth`}
                placeholder={t('auth.namePlaceholder')}
              />
              {errors.name && <p className="mt-1 text-sm text-red-500">{errors.name}</p>}
            </div>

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

            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-primary mb-2">
                {t('auth.phone')} <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                id="phone"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                className={`w-full px-4 py-3 bg-white border ${
                  errors.phone ? 'border-red-500' : 'border-border'
                } focus:border-accent-dark focus:outline-none transition-smooth`}
                placeholder={t('auth.phonePlaceholder')}
              />
              {errors.phone && <p className="mt-1 text-sm text-red-500">{errors.phone}</p>}
            </div>

            <div>
              <label htmlFor="company" className="block text-sm font-medium text-primary mb-2">
                {t('auth.company')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="company"
                name="company"
                value={formData.company}
                onChange={handleChange}
                className={`w-full px-4 py-3 bg-white border ${
                  errors.company ? 'border-red-500' : 'border-border'
                } focus:border-accent-dark focus:outline-none transition-smooth`}
                placeholder={t('auth.companyPlaceholder')}
              />
              {errors.company && <p className="mt-1 text-sm text-red-500">{errors.company}</p>}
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
              {isSubmitting ? t('auth.registering') : t('auth.registerButton')}
            </button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-secondary">
              {t('auth.haveAccount')}{' '}
              <Link href="/login" className="text-accent-dark hover:underline font-medium">
                {t('auth.loginNow')}
              </Link>
            </p>
          </div>
        </div>
      </div>

      <div className="hidden lg:flex lg:w-1/2 relative">
        <Image
          src="/assets/images/hero/home-banner-bg.png"
          alt="Register"
          fill
          className="object-cover"
          priority
        />
        <div className="absolute inset-0 bg-primary/80 flex items-center justify-center p-12">
          <div className="text-white text-center">
            <h1 className="text-5xl font-heading mb-4">KLEARVOY</h1>
            <p className="text-xl opacity-90">{t('auth.registerSubtitle')}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
