import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { map, Observable, of } from 'rxjs';
import { HttpAuthService } from './http-auth.service';

export function ensureSessionReady(auth: HttpAuthService): Observable<boolean> {
  if (auth.isAuthenticated()) {
    return of(true);
  }
  return auth.silentRefresh();
}

export const authGuard: CanActivateFn = (
  _route,
  state
): Observable<boolean | UrlTree> => {
  const auth = inject(HttpAuthService);
  const router = inject(Router);

  return ensureSessionReady(auth).pipe(
    map((ok) => {
      if (ok && auth.isAuthenticated()) {
        return true;
      }
      return router.createUrlTree(['/login'], {
        queryParams: { returnUrl: state.url },
      });
    })
  );
};
