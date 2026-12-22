import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UserRole } from './auth.models';

export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  bio?: string;
  updatedAt?: string;
}

@Injectable({
  providedIn: 'root',
})
export class AdminUsersService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = (environment.apiBaseUrl || '/api').replace(/\/+$/, '');

  getUsers(): Observable<AdminUserRecord[]> {
    return this.http.get<{ users: AdminUserRecord[] }>(`${this.apiBase}/admin/users`).pipe(
      map((res) => res.users ?? []),
      catchError((err: HttpErrorResponse) =>
        throwError(
          () =>
            new Error(
              err?.error?.message || 'Не вдалося завантажити список користувачів.'
            )
        )
      )
    );
  }

  updateUserRole(userId: string, role: UserRole): Observable<AdminUserRecord> {
    return this.http
      .patch<{ user: AdminUserRecord }>(`${this.apiBase}/admin/users/${userId}/role`, {
        role,
      })
      .pipe(
        map((res) => res.user),
        catchError((err: HttpErrorResponse) =>
          throwError(
            () => new Error(err?.error?.message || 'Не вдалося оновити роль користувача.')
          )
        )
      );
  }
}
