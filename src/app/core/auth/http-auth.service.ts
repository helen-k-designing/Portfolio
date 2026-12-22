import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuthResponse,
  AuthTokens,
  AuthUser,
  getPermissionsForRole,
  PasswordChangeRequest,
  ProfileResponse,
  ProfileUpdateRequest,
  UserRole,
} from './auth.models';

export type AuthModalMode = 'login' | 'register' | 'verify-email' | null;
export type EmailVerificationMode = 'stub' | 'disabled' | 'live';

interface AuthSessionPayload extends Partial<AuthResponse> {
  accessToken?: string;
  verificationMode?: EmailVerificationMode;
  requiresEmailVerification?: boolean;
}

const ACCESS_TOKEN_KEY = 'helen_k_access_token_v1';
const REFRESH_TOKEN_KEY = 'helen_k_refresh_token_v1';
const USER_KEY = 'helen_k_http_user_v1';

const LEGACY_STORAGE_KEYS = ['helen_k_auth_user_v1', 'helen_k_users_db_v1'] as const;
const SILENT_REFRESH_COOLDOWN_MS = 10_000;

@Injectable({
  providedIn: 'root',
})
export class HttpAuthService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = (environment.apiBaseUrl || '/api').replace(/\/+$/, '');

  private readonly userSignal = signal<AuthUser | null>(this.readStorage<AuthUser>(USER_KEY));
  private readonly accessTokenSignal = signal<string | null>(this.readToken(ACCESS_TOKEN_KEY));
  private readonly refreshTokenSignal = signal<string | null>(this.readToken(REFRESH_TOKEN_KEY));
  private readonly verificationModeSignal = signal<EmailVerificationMode>('stub');
  private readonly requiresEmailVerificationSignal = signal<boolean>(false);
  private readonly loadingSignal = signal(false);
  private readonly errorSignal = signal<string | null>(null);

  readonly authModalMode = signal<AuthModalMode>(null);
  readonly isProfileModalOpen = signal(false);

  private refreshInFlight$: Observable<AuthTokens | null> | null = null;
  private lastSilentRefreshAt = 0;

  readonly currentUser = this.userSignal.asReadonly();
  readonly accessToken = this.accessTokenSignal.asReadonly();
  readonly verificationMode = this.verificationModeSignal.asReadonly();
  readonly requiresEmailVerification = this.requiresEmailVerificationSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();

  readonly isAuthenticated = computed(
    () => this.userSignal() !== null && !!this.accessTokenSignal()
  );
  readonly currentRole = computed<UserRole>(() => this.userSignal()?.role ?? 'guest');
  readonly permissions = computed(() => getPermissionsForRole(this.currentRole()));

  readonly isAdmin = computed(() => this.currentRole() === 'admin');
  readonly isDeveloper = computed(() => this.currentRole() === 'developer');
  readonly canComment = computed(() => this.permissions().canComment);
  readonly canManagePosts = computed(() => this.permissions().canManagePosts);
  readonly canModerateComments = computed(() => this.permissions().canModerateComments);
  readonly canAccessDeveloperTools = computed(() => this.permissions().canAccessDeveloperTools);

  openModal(mode: Exclude<AuthModalMode, null>): void {
    this.isProfileModalOpen.set(false);
    this.errorSignal.set(null);
    this.authModalMode.set(mode);
  }

  closeModal(): void {
    this.authModalMode.set(null);
  }

  openProfileModal(): void {
    if (this.userSignal()) {
      this.authModalMode.set(null);
      this.isProfileModalOpen.set(true);
    }
  }

  closeProfileModal(): void {
    this.isProfileModalOpen.set(false);
  }

  login(email: string, password: string): Observable<AuthUser> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .post<AuthSessionPayload>(`${this.apiBase}/auth/login`, {
        email: email.trim().toLowerCase(),
        password,
      })
      .pipe(
        tap((res) => this.applySession(res)),
        map((res) => res.user as AuthUser),
        catchError((err) => this.handleError(err, 'Невірний email або пароль.')),
        finalize(() => this.loadingSignal.set(false))
      );
  }

  register(name: string, email: string, password: string): Observable<AuthUser | null> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .post<AuthSessionPayload>(`${this.apiBase}/auth/register`, {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      })
      .pipe(
        tap((res) => this.applySession(res)),
        map((res) => res.user ?? null),
        catchError((err) => this.handleError(err, 'Не вдалося зареєструватися.')),
        finalize(() => this.loadingSignal.set(false))
      );
  }

  verifyEmail(email: string, code: string): Observable<AuthUser | null> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .post<AuthSessionPayload>(`${this.apiBase}/auth/verify-email`, {
        email: email.trim().toLowerCase(),
        code: code.trim(),
      })
      .pipe(
        tap((res) => {
          this.applySession(res);
          this.requiresEmailVerificationSignal.set(false);
        }),
        map((res) => res.user ?? null),
        catchError((err) => this.handleError(err, 'Невірний або прострочений код підтвердження.')),
        finalize(() => this.loadingSignal.set(false))
      );
  }

  resendVerificationCode(email: string): Observable<void> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .post<void>(`${this.apiBase}/auth/resend-verification`, {
        email: email.trim().toLowerCase(),
      })
      .pipe(
        catchError((err) => this.handleError(err, 'Не вдалося повторно надіслати код.')),
        finalize(() => this.loadingSignal.set(false))
      );
  }

  refreshTokens(): Observable<AuthTokens | null> {
    const refreshToken = this.refreshTokenSignal();
    if (!refreshToken) {
      this.clearSession();
      return of(null);
    }

    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }

    this.refreshInFlight$ = this.http
      .post<AuthSessionPayload>(`${this.apiBase}/auth/refresh`, {
        refreshToken,
      })
      .pipe(
        tap((res) => {
          this.applySession(res);
          this.lastSilentRefreshAt = Date.now();
        }),
        map((res) =>
          res.accessToken
            ? {
                accessToken: res.accessToken,
                refreshToken: res.refreshToken ?? refreshToken,
              }
            : null
        ),
        catchError((err: HttpErrorResponse) => {
          if (err.status === 401 || err.status === 403) {
            this.clearSession();
          }
          return of(null);
        }),
        finalize(() => {
          this.refreshInFlight$ = null;
        }),
        shareReplay(1)
      );

    return this.refreshInFlight$;
  }

  silentRefresh(): Observable<boolean> {
    if (!this.refreshTokenSignal()) {
      return of(false);
    }

    const now = Date.now();
    if (now - this.lastSilentRefreshAt < SILENT_REFRESH_COOLDOWN_MS) {
      return of(this.isAuthenticated());
    }

    return this.refreshTokens().pipe(map((tokens) => tokens !== null));
  }

  fetchProfile(): Observable<AuthUser> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.requestProfileWithRetry(() =>
      this.http.get<ProfileResponse>(`${this.apiBase}/profile`)
    ).pipe(
      map((res) => res.user),
      tap((user) => {
        this.userSignal.set(user);
        this.writeStorage(USER_KEY, user);
      }),
      catchError((err) => this.handleError(err, 'Не вдалося завантажити профіль.')),
      finalize(() => this.loadingSignal.set(false))
    );
  }

  updateProfile(payload: ProfileUpdateRequest): Observable<AuthUser> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.requestProfileWithRetry(() =>
      this.http.patch<ProfileResponse>(`${this.apiBase}/profile`, payload)
    ).pipe(
      map((res) => res.user),
      tap((user) => {
        this.userSignal.set(user);
        this.writeStorage(USER_KEY, user);
        this.closeProfileModal();
      }),
      catchError((err) => this.handleError(err, 'Не вдалося оновити профіль.')),
      finalize(() => this.loadingSignal.set(false))
    );
  }

  changePassword(payload: PasswordChangeRequest): Observable<void> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http.patch<void>(`${this.apiBase}/profile/password`, payload).pipe(
      catchError((err) => this.handleError(err, 'Не вдалося змінити пароль.')),
      finalize(() => this.loadingSignal.set(false))
    );
  }

  logout(): Observable<void> {
    const refreshToken = this.refreshTokenSignal();
    const accessToken = this.accessTokenSignal();
    this.clearSession();
    this.errorSignal.set(null);
    this.lastSilentRefreshAt = 0;

    if (!refreshToken && !accessToken) {
      return of(void 0);
    }

    const headers = accessToken
      ? new HttpHeaders({ Authorization: `Bearer ${accessToken}` })
      : undefined;

    return this.http
      .post<void>(`${this.apiBase}/auth/logout`, { refreshToken }, { headers })
      .pipe(catchError(() => of(void 0)));
  }

  private handleError(err: unknown, fallback: string): Observable<never> {
    const message = this.extractErrorMessage(err, fallback);
    this.errorSignal.set(message);
    return throwError(() => new Error(message));
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const payload = err.error;
      if (typeof payload === 'string' && payload.trim()) {
        return payload.trim();
      }
      if (payload && typeof payload === 'object') {
        if (typeof payload.message === 'string' && payload.message.trim()) {
          return payload.message.trim();
        }
        if (Array.isArray(payload.errors) && payload.errors.length > 0) {
          const first = payload.errors[0];
          if (typeof first === 'string' && first.trim()) return first.trim();
          if (first && typeof first.message === 'string') return first.message;
        }
      }
    }

    if (err instanceof Error && err.message.trim()) {
      return err.message.trim();
    }

    return fallback;
  }

  private requestProfileWithRetry<T>(requestFn: () => Observable<T>): Observable<T> {
    return requestFn().pipe(
      catchError((err: HttpErrorResponse) => {
        if (err.status !== 401 || !this.refreshTokenSignal()) {
          return throwError(() => err);
        }

        return this.refreshTokens().pipe(
          switchMap((tokens) => {
            if (!tokens) {
              return throwError(() => err);
            }
            return requestFn();
          })
        );
      })
    );
  }

  private applySession(res: AuthSessionPayload): void {
    const nextUser = res.user ?? this.userSignal();
    const nextAccess = res.accessToken ?? this.accessTokenSignal();
    const nextRefresh = res.refreshToken ?? this.refreshTokenSignal();

    if (res.verificationMode) {
      this.verificationModeSignal.set(res.verificationMode);
    }
    if (typeof res.requiresEmailVerification === 'boolean') {
      this.requiresEmailVerificationSignal.set(res.requiresEmailVerification);
    }

    this.userSignal.set(nextUser);
    if (nextAccess) {
      this.accessTokenSignal.set(nextAccess);
      this.writeToken(ACCESS_TOKEN_KEY, nextAccess);
    }
    this.refreshTokenSignal.set(nextRefresh);

    if (nextUser) {
      this.writeStorage(USER_KEY, nextUser);
    }
    if (nextRefresh) {
      this.writeToken(REFRESH_TOKEN_KEY, nextRefresh);
    }
  }

  private clearSession(): void {
    this.isProfileModalOpen.set(false);
    this.userSignal.set(null);
    this.accessTokenSignal.set(null);
    this.refreshTokenSignal.set(null);
    this.requiresEmailVerificationSignal.set(false);

    this.removeStorage(USER_KEY);
    this.removeStorage(ACCESS_TOKEN_KEY);
    this.removeStorage(REFRESH_TOKEN_KEY);

    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      this.removeStorage(legacyKey);
    }
  }

  private readToken(key: string): string | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeToken(key: string, value: string): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ігноруємо помилки сховища
    }
  }

  private readStorage<T>(key: string): T | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  private writeStorage<T>(key: string, value: T): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ігноруємо помилки сховища
    }
  }

  private removeStorage(key: string): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(key);
    } catch {
      // Ігноруємо помилки сховища
    }
  }
}
