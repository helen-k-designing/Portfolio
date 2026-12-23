import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { BehaviorSubject, catchError, filter, switchMap, take, throwError } from 'rxjs';
import { HttpAuthService } from './http-auth.service';

type RefreshState = string | null | false;

let isRefreshing = false;
const refreshSubject$ = new BehaviorSubject<RefreshState>(null);

function attachBearer(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  if (!token) {
    return req;
  }
  return req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(HttpAuthService);

  const isAuthEndpoint =
    req.url.includes('/auth/login') ||
    req.url.includes('/auth/register') ||
    req.url.includes('/auth/verify-email') ||
    req.url.includes('/auth/resend-verification') ||
    req.url.includes('/auth/refresh') ||
    req.url.includes('/auth/logout');

  const requestWithToken = isAuthEndpoint ? req : attachBearer(req, auth.accessToken());

  return next(requestWithToken).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || isAuthEndpoint) {
        return throwError(() => error);
      }

      if (!isRefreshing) {
        isRefreshing = true;
        refreshSubject$.next(null);

        return auth.refreshTokens().pipe(
          switchMap((tokens) => {
            isRefreshing = false;
            const nextToken = tokens?.accessToken ?? null;
            refreshSubject$.next(nextToken ?? false);

            if (!nextToken) {
              return throwError(() => error);
            }

            return next(attachBearer(req, nextToken));
          }),
          catchError((refreshErr) => {
            isRefreshing = false;
            refreshSubject$.next(false);
            return throwError(() => refreshErr);
          })
        );
      }

      return refreshSubject$.pipe(
        filter((state): state is string | false => state !== null),
        take(1),
        switchMap((state) => {
          if (state === false) {
            return throwError(() => error);
          }
          return next(attachBearer(req, state));
        })
      );
    })
  );
};
