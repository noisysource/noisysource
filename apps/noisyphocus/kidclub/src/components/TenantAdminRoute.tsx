import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useUser } from '@shared/hooks';
import { isTenantStaff } from '@shared/lib/tenant';
import { TENANT_ID } from '../lib/tenant';

/**
 * The admin area of the current company: its own staff, or the platform's
 * owner. For Arco-Íris that is `roles.rainbowAdmin`, as ProtectRoute checked
 * before; an Arco-Íris admin is not staff of another company, nor the other
 * way round. This only decides what the app shows: the Firestore rules and
 * the functions make the same check on every read, write and call.
 */
export function TenantAdminRoute({ children }: { children: ReactNode }) {
  const user = useUser();
  const location = useLocation();

  if (user === undefined) {
    return (
      <div className="flex items-center justify-center h-screen text-white">
        <div className="animate-spin rounded-full h-12 w-12 border-t-4 border-white" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (!isTenantStaff(user, TENANT_ID)) return <Navigate to="/not-authorized" replace />;
  return <>{children}</>;
}
