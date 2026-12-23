import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { environment } from '../../../../environments/environment';
import { BlogService } from '../blog.service';
import { HttpAuthService } from '../../../core/auth/http-auth.service';
import {
  AdminUsersService,
  AdminUserRecord,
} from '../../../core/auth/admin-users.service';
import { UserRole } from '../../../core/auth/auth.models';

@Component({
  selector: 'app-developer-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (canAccessDeveloperTools()) {
      <aside class="dev-panel" aria-label="Діагностична панель розробника">
        <div class="dev-panel__header">
          <span class="dev-panel__badge">DEV TOOLS</span>
          <span class="dev-panel__role">Роль: {{ currentRole() }}</span>
        </div>

        <dl class="dev-panel__meta">
          <div>
            <dt>Provider</dt>
            <dd>{{ env.backendProvider }}</dd>
          </div>
          <div>
            <dt>API Base</dt>
            <dd>{{ env.apiBaseUrl }}</dd>
          </div>
          <div>
            <dt>Mock backend</dt>
            <dd>{{ env.useMockBackend ? 'true (localStorage)' : 'false (HTTP API)' }}</dd>
          </div>
          <div>
            <dt>Production</dt>
            <dd>{{ env.production ? 'true' : 'false' }}</dd>
          </div>
          <div>
            <dt>Постів у стані</dt>
            <dd>{{ blogService.posts().length }}</dd>
          </div>
        </dl>

        <div class="dev-panel__section">
          <span class="dev-panel__label">Доступні ролі системи (лише індикатор):</span>
          <div class="dev-panel__roles" role="list">
            @for (role of roles; track role) {
              <span
                role="listitem"
                class="dev-chip"
                [class.is-active]="currentRole() === role"
                [attr.aria-current]="currentRole() === role ? 'true' : null">
                {{ role }}
              </span>
            }
          </div>
        </div>

        <div class="dev-panel__actions">
          <button
            type="button"
            class="dev-reset-btn"
            [disabled]="isResetting()"
            (click)="resetDemo()">
            {{ isResetting() ? 'Скидання...' : 'Скинути демо-дані' }}
          </button>

          @if (statusMessage()) {
            <span class="dev-panel__status" role="status">{{ statusMessage() }}</span>
          }
        </div>

        <section class="dev-users" aria-label="Керування ролями користувачів">
          <div class="dev-users__head">
            <span class="dev-panel__label">Керування ролями користувачів:</span>
            <button
              type="button"
              class="dev-reset-btn"
              [disabled]="loadingUsers()"
              (click)="loadUsers()">
              {{ loadingUsers() ? 'Завантаження...' : 'Оновити список' }}
            </button>
          </div>

          @if (usersError()) {
            <p class="dev-panel__error" role="alert">{{ usersError() }}</p>
          }

          <div class="dev-users__list">
            @for (user of users(); track user.id) {
              <div class="dev-user-row">
                <div class="dev-user-row__info">
                  <strong>{{ user.name }}</strong>
                  <span>{{ user.email }}</span>
                </div>

                <select
                  class="dev-select"
                  [id]="'dev-role-' + user.id"
                  [name]="'devRole_' + user.id"
                  [attr.aria-label]="'Роль для ' + user.email"
                  [disabled]="updatingUserId() === user.id"
                  [ngModel]="user.role"
                  (ngModelChange)="onRoleChange(user, $event)">
                  @for (role of assignableRoles; track role) {
                    <option
                      [value]="role"
                      [disabled]="!canAssignRole(role)">
                      {{ role }}
                    </option>
                  }
                </select>
              </div>
            } @empty {
              @if (!loadingUsers()) {
                <p class="dev-panel__role">Список користувачів порожній.</p>
              }
            }
          </div>
        </section>
      </aside>
    }
  `,
  styles: [`
    .dev-panel {
      margin: 1.5rem 0;
      padding: 1.15rem 1.35rem;
      border-radius: 18px;
      background: rgba(35, 19, 61, 0.9);
      border: 1px solid rgba(215, 170, 255, 0.32);
      color: #ffffff;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }

    .dev-panel__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      margin-bottom: 0.9rem;
    }

    .dev-panel__badge {
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.8px;
      background: rgba(185, 139, 224, 0.22);
      color: #e9d5ff;
      border: 1px solid rgba(215, 170, 255, 0.35);
    }

    .dev-panel__role {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.78);
      margin: 0;
    }

    .dev-panel__meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 0.65rem;
      margin: 0 0 1rem;
    }

    .dev-panel__meta div {
      padding: 0.55rem 0.7rem;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.05);
    }

    .dev-panel__meta dt {
      font-size: 11px;
      color: rgba(255, 255, 255, 0.58);
      margin-bottom: 2px;
    }

    .dev-panel__meta dd {
      margin: 0;
      font-size: 12px;
      font-weight: 500;
      color: #f3e8ff;
      overflow-wrap: anywhere;
    }

    .dev-panel__section {
      margin-bottom: 1rem;
    }

    .dev-panel__label {
      display: block;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.75);
      margin-bottom: 0.45rem;
    }

    .dev-panel__roles {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }

    .dev-chip {
      display: inline-flex;
      align-items: center;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(255, 255, 255, 0.06);
      color: rgba(255, 255, 255, 0.85);
      font-size: 12px;
      user-select: none;
    }

    .dev-chip.is-active {
      background: linear-gradient(100deg, #ffffff 0%, #d7aaff 100%);
      color: #28123e;
      border-color: #ffffff;
      font-weight: 500;
    }

    .dev-panel__actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
    }

    .dev-reset-btn {
      padding: 8px 16px;
      border-radius: 999px;
      border: 1px solid rgba(215, 170, 255, 0.45);
      background: rgba(185, 139, 224, 0.18);
      color: #ffffff;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .dev-reset-btn:hover:not(:disabled) {
      background: rgba(215, 170, 255, 0.3);
    }

    .dev-reset-btn:focus-visible {
      outline: 2px solid #d7aaff;
      outline-offset: 2px;
    }

    .dev-panel__status {
      font-size: 12px;
      color: #d8b4fe;
    }

    .dev-users {
      margin-top: 1.15rem;
      padding-top: 1rem;
      border-top: 1px solid rgba(215, 170, 255, 0.2);
    }

    .dev-users__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      margin-bottom: 0.75rem;
    }

    .dev-users__head .dev-panel__label {
      margin-bottom: 0;
    }

    .dev-users__list {
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
    }

    .dev-user-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.65rem 0.85rem;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.05);
    }

    .dev-user-row__info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .dev-user-row__info strong {
      font-size: 13px;
      color: #ffffff;
    }

    .dev-user-row__info span {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.68);
      overflow-wrap: anywhere;
    }

    .dev-select {
      padding: 6px 10px;
      border-radius: 10px;
      border: 1px solid rgba(215, 170, 255, 0.4);
      background: #28123e;
      color: #ffffff;
      font-size: 12px;
      cursor: pointer;
    }

    .dev-select:focus-visible {
      outline: 2px solid #d7aaff;
      outline-offset: 2px;
    }

    .dev-panel__error {
      margin: 0 0 0.65rem;
      font-size: 12px;
      color: #fda4af;
    }
  `],
})
export class DeveloperPanelComponent {
  readonly httpAuth = inject(HttpAuthService);
  readonly blogService = inject(BlogService);
  private readonly adminUsers = inject(AdminUsersService);
  readonly env = environment;

  readonly roles: UserRole[] = ['guest', 'user', 'admin', 'developer'];
  readonly assignableRoles: UserRole[] = ['user', 'admin', 'developer'];

  readonly users = signal<AdminUserRecord[]>([]);
  readonly loadingUsers = signal(false);
  readonly updatingUserId = signal<string | null>(null);
  readonly usersError = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);
  readonly isResetting = signal(false);

  readonly currentRole = computed<UserRole>(() => this.httpAuth.currentRole());
  readonly canAccessDeveloperTools = computed(() =>
    this.httpAuth.canAccessDeveloperTools()
  );

  constructor() {
    effect(() => {
      if (this.canAccessDeveloperTools() && this.httpAuth.isAuthenticated()) {
        this.loadUsers();
      } else {
        this.users.set([]);
      }
    });
  }

  canAssignRole(role: UserRole): boolean {
    if (role === 'developer') {
      return this.currentRole() === 'developer';
    }
    return true;
  }

  loadUsers(): void {
    this.loadingUsers.set(true);
    this.usersError.set(null);

    this.adminUsers.getUsers().subscribe({
      next: (list) => {
        this.users.set(list);
        this.loadingUsers.set(false);
      },
      error: (err: Error) => {
        this.usersError.set(err.message);
        this.loadingUsers.set(false);
      },
    });
  }

  onRoleChange(user: AdminUserRecord, nextRole: UserRole): void {
    if (nextRole === user.role) {
      return;
    }

    if (!this.canAssignRole(nextRole)) {
      this.usersError.set('Лише розробник може призначати роль developer.');
      this.loadUsers();
      return;
    }

    this.updatingUserId.set(user.id);
    this.usersError.set(null);
    this.statusMessage.set(null);

    this.adminUsers.updateUserRole(user.id, nextRole).subscribe({
      next: (updated) => {
        this.users.update((list) =>
          list.map((item) => (item.id === updated.id ? updated : item))
        );
        this.statusMessage.set(
          `Роль для ${updated.email} змінено на "${updated.role}".`
        );
        this.updatingUserId.set(null);

        if (updated.id === this.httpAuth.currentUser()?.id) {
          this.httpAuth.fetchProfile().subscribe({ error: () => {} });
        }
      },
      error: (err: Error) => {
        this.usersError.set(err.message);
        this.updatingUserId.set(null);
        this.loadUsers();
      },
    });
  }

  async resetDemo(): Promise<void> {
    this.isResetting.set(true);
    this.statusMessage.set(null);

    try {
      await this.blogService.resetDemoData();
      this.statusMessage.set('Демо-дані скинуто до початкового стану.');
    } finally {
      this.isResetting.set(false);
    }
  }
}
