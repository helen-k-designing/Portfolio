import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { map, Observable } from 'rxjs';
import { HttpAuthService } from './http-auth.service';
import { RolePermissions, UserRole } from './auth.models';
import { ensureSessionReady } from './auth.guard';

type PermissionKey = keyof RolePermissions;

function hasRequiredPermissions(
  auth: HttpAuthService,
  required: PermissionKey[]
): boolean {
  if (!required.length) {
    return true;
  }
  const perms = auth.permissions();
  return required.every((key) => Boolean(perms[key]));
}

export const roleGuard: CanActivateFn = (
  route,
  state
): Observable<boolean | UrlTree> => {
  const auth = inject(HttpAuthService);
  const router = inject(Router);

  return ensureSessionReady(auth).pipe(
    map((ok) => {
      if (!ok || !auth.isAuthenticated()) {
        return router.createUrlTree(['/login'], {
          queryParams: { returnUrl: state.url },
        });
      }

      const allowedRoles = (route.data?.['roles'] as UserRole[] | undefined) ?? [];
      const requiredPermissions =
        (route.data?.['permissions'] as PermissionKey[] | undefined) ?? [];

      const roleOk =
        allowedRoles.length === 0 || allowedRoles.includes(auth.currentRole());
      const permissionsOk = hasRequiredPermissions(auth, requiredPermissions);

      if (roleOk && permissionsOk) {
        return true;
      }

      return router.createUrlTree(['/forbidden']);
    })
  );
};
