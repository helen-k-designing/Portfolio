import { Component, computed, effect, inject, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { HttpAuthService } from '../core/auth/http-auth.service';
import { UserRole } from '../core/auth/auth.models';

interface CalendarDayCell {
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isDisabled: boolean;
  isSelected: boolean;
  isToday: boolean;
}

const ROLE_LABELS_UA: Partial<Record<UserRole, string>> & Record<string, string> = {
  guest: 'Гість',
  user: 'Користувач',
  author: 'Автор',
  admin: 'Адміністратор',
  developer: 'Розробник',
};

const MONTHS_UA = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
];

const WEEKDAYS_UA = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './user-profile.html',
  styleUrls: ['./user-profile.css', './violet-calendar.css'],
})
export class UserProfile {
  readonly httpAuth = inject(HttpAuthService);
  readonly currentUser = this.httpAuth.currentUser;

  readonly closed = output<void>();
  readonly saved = output<void>();

  readonly firstName = signal('');
  readonly lastName = signal('');
  readonly birthDate = signal('');
  readonly bio = signal('');
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly isSaving = signal(false);

  // Зміна пароля
  readonly currentPassword = signal('');
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');
  readonly passwordError = signal<string | null>(null);
  readonly passwordSuccess = signal<string | null>(null);
  readonly isChangingPassword = signal(false);

  readonly isCalendarOpen = signal(false);
  readonly viewYear = signal(1995);
  readonly viewMonth = signal(0);

  readonly weekdays = WEEKDAYS_UA;
  readonly months = MONTHS_UA;

  readonly yearsList = computed(() => {
    const currentYear = new Date().getFullYear();
    const list: number[] = [];
    for (let y = currentYear; y >= 1920; y--) {
      list.push(y);
    }
    return list;
  });

  readonly formattedBirthDate = computed(() => {
    const raw = this.birthDate();
    if (!raw) return 'Оберіть дату народження';
    const [y, m, d] = raw.split('-');
    if (!y || !m || !d) return raw;
    return `${d}.${m}.${y}`;
  });

  readonly calendarDays = computed<CalendarDayCell[]>(() => {
    const year = this.viewYear();
    const month = this.viewMonth();
    const selected = this.birthDate();

    const firstDayOfMonth = new Date(year, month, 1);
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const gridStart = new Date(year, month, 1 - startOffset);

    const today = new Date();
    const todayIso = this.toIsoDate(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );
    const todayEnd = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      23,
      59,
      59,
      999
    );

    const cells: CalendarDayCell[] = [];
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i
      );
      const y = cellDate.getFullYear();
      const m = cellDate.getMonth();
      const d = cellDate.getDate();
      const iso = this.toIsoDate(y, m, d);

      cells.push({
        isoDate: iso,
        dayNumber: d,
        inCurrentMonth: m === month,
        isDisabled: cellDate > todayEnd,
        isSelected: iso === selected,
        isToday: iso === todayIso,
      });
    }
    return cells;
  });

  private initializedUserId: string | null = null;

  constructor() {
    effect(() => {
      const user = this.httpAuth.currentUser();
      if (!user) {
        this.initializedUserId = null;
        return;
      }

      if (this.initializedUserId === user.id) {
        return;
      }
      this.initializedUserId = user.id;

      const parts = (user.name ?? '').trim().split(/\s+/).filter(Boolean);
      this.firstName.set(user.firstName ?? parts[0] ?? '');
      this.lastName.set(
        user.lastName ?? (parts.length > 1 ? parts.slice(1).join(' ') : '')
      );
      this.birthDate.set(user.birthDate ?? '');
      this.bio.set(user.bio ?? '');
      this.errorMessage.set(null);
      this.successMessage.set(null);
      this.syncCalendarViewFromBirthDate(user.birthDate);
    });
  }

  getRoleLabel(role: UserRole): string {
    return ROLE_LABELS_UA[role] ?? role;
  }

  onProfileFieldChange(): void {
    if (this.errorMessage()) this.errorMessage.set(null);
    if (this.successMessage()) this.successMessage.set(null);
  }

  onPasswordFieldChange(): void {
    if (this.passwordError()) this.passwordError.set(null);
    if (this.passwordSuccess()) this.passwordSuccess.set(null);
  }

  toggleCalendar(): void {
    if (!this.isCalendarOpen()) {
      this.syncCalendarViewFromBirthDate(this.birthDate());
    }
    this.isCalendarOpen.update((v) => !v);
  }

  selectDate(cell: CalendarDayCell): void {
    if (cell.isDisabled) return;
    this.birthDate.set(cell.isoDate);
    this.viewYear.set(Number(cell.isoDate.slice(0, 4)));
    this.viewMonth.set(Number(cell.isoDate.slice(5, 7)) - 1);
    this.isCalendarOpen.set(false);
    this.onProfileFieldChange();
  }

  clearBirthDate(event: MouseEvent): void {
    event.stopPropagation();
    this.birthDate.set('');
    this.onProfileFieldChange();
  }

  prevMonth(): void {
    if (this.viewMonth() === 0) {
      this.viewMonth.set(11);
      this.viewYear.update((y) => Math.max(1920, y - 1));
    } else {
      this.viewMonth.update((m) => m - 1);
    }
  }

  nextMonth(): void {
    if (this.viewMonth() === 11) {
      this.viewMonth.set(0);
      this.viewYear.update((y) => Math.min(new Date().getFullYear(), y + 1));
    } else {
      this.viewMonth.update((m) => m + 1);
    }
  }

  onYearChange(value: string | number): void {
    const parsed = Number(value);
    if (!Number.isNaN(parsed)) {
      this.viewYear.set(parsed);
    }
  }

  onMonthChange(value: string | number): void {
    const parsed = Number(value);
    if (!Number.isNaN(parsed)) {
      this.viewMonth.set(parsed);
    }
  }

  onSubmit(): void {
    if (this.isSaving()) return;

    const trimmedFirst = this.firstName().trim();
    if (trimmedFirst.length < 2) {
      this.errorMessage.set("Ім'я має містити щонайменше 2 символи.");
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.httpAuth
      .updateProfile({
        firstName: trimmedFirst,
        lastName: this.lastName().trim(),
        birthDate: this.birthDate() || undefined,
        bio: this.bio().trim() || undefined,
      })
      .pipe(finalize(() => this.isSaving.set(false)))
      .subscribe({
        next: () => {
          this.successMessage.set('Профіль оновлено.');
          this.saved.emit();
        },
        error: (err) => {
          this.errorMessage.set(
            err?.error?.message || err?.message || 'Не вдалося зберегти профіль.'
          );
        },
      });
  }

  onChangePassword(): void {
    if (this.isChangingPassword()) return;

    const currentPassword = this.currentPassword();
    const newPassword = this.newPassword();
    const confirmPassword = this.confirmPassword();

    this.passwordError.set(null);
    this.passwordSuccess.set(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      this.passwordError.set('Заповніть усі поля для зміни пароля.');
      return;
    }

    if (newPassword.length < 6) {
      this.passwordError.set('Новий пароль має містити щонайменше 6 символів.');
      return;
    }

    if (newPassword !== confirmPassword) {
      this.passwordError.set('Новий пароль і підтвердження не збігаються.');
      return;
    }

    this.isChangingPassword.set(true);

    this.httpAuth
      .changePassword({ currentPassword, newPassword })
      .pipe(finalize(() => this.isChangingPassword.set(false)))
      .subscribe({
        next: (res) => {
          this.currentPassword.set('');
          this.newPassword.set('');
          this.confirmPassword.set('');
          this.passwordSuccess.set(res?.message || 'Пароль успішно змінено.');
        },
        error: (err) => {
          this.passwordError.set(
            err?.error?.message || err?.message || 'Не вдалося змінити пароль.'
          );
        },
      });
  }

  close(): void {
    this.closed.emit();
  }

  private syncCalendarViewFromBirthDate(birthDate?: string): void {
    if (birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      const [y, m] = birthDate.split('-').map(Number);
      this.viewYear.set(y);
      this.viewMonth.set(Math.min(11, Math.max(0, m - 1)));
      return;
    }
    this.viewYear.set(1995);
    this.viewMonth.set(0);
  }

  private toIsoDate(year: number, monthZeroBased: number, day: number): string {
    const mm = String(monthZeroBased + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }
}
