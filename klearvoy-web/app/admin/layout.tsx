'use client';

import AdminRoute from '@/components/AdminRoute';
import AdminSidebar from '@/components/admin/Sidebar';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminRoute>
      <div className="admin-dark min-h-screen flex">
        <AdminSidebar />
        <main className="flex-1 ml-60 p-8 animate-pageEnter">
          {children}
        </main>
      </div>
    </AdminRoute>
  );
}
