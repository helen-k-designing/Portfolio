import { Component, HostListener, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { EmailVerificationMode, HttpAuthService } from '../../../core/auth/http-auth.service';

export type { EmailVerificationMode };

type ModalViewMode = 'login' | 'register' | 'verify-email' | 'forgot-password' | 'reset-password';

type AuthErrorLike = {
  message?: string;
  error?:
    | string
    | {
        message?: string;
      };
};

@Component({
  selector: 'app-auth-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './auth-modal.component.html',
  styleUrl: './auth-modal.component.css',
})
export class AuthModalComponent implements OnDestroy {
  private readonly httpAuth = inject(HttpAuthService);

  readonly authModalMode = this.httpAuth.authModalMode;
  readonly name = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly pendingEmail = signal('');
  readonly verificationCode = signal('');
  readonly resetCode = signal('');
  readonly newPassword = signal('');
  readonly confirmNewPassword = signal('');
  readonly verificationMode = signal<EmailVerificationMode>('stub');
  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly showNewPassword = signal(false);
  readonly isSubmitting = signal(false);
  readonly resendCooldown = signal(0);
  readonly infoMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly isStubVerification = computed(() => this.verificationMode() === 'stub');

  private cooldownTimer: ReturnType<typeof setInterval> | null = null;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.authModalMode()) {
      this.closeModal();
    }
  }

  ngOnDestroy(): void {
    this.clearCooldown();
  }

  openModal(mode: ModalViewMode): void {
    this.clearMessages();
    this.verificationMode.set(this.httpAuth.verificationMode());
    this.httpAuth.openModal(mode as never);
  }

  closeModal(): void {
    if (this.isSubmitting()) return;
    this.resetTransientState();
    this.httpAuth.closeModal();
  }

  switchMode(mode: ModalViewMode): void {
    this.clearMessages();
    this.confirmPassword.set('');
    this.verificationCode.set('');
    this.resetCode.set('');
    this.newPassword.set('');
    this.confirmNewPassword.set('');
    this.showPassword.set(false);
    this.showConfirmPassword.set(false);
    this.showNewPassword.set(false);
    this.openModal(mode);
  }

  clearError(): void {
    if (this.errorMessage()) {
      this.errorMessage.set(null);
    }
  }

  clearMessages(): void {
    this.errorMessage.set(null);
    this.infoMessage.set(null);
  }

  submit(mode: 'login' | 'register' | 'verify-email'): void {
    if (mode === 'verify-email') {
      this.verifyCode(this.isStubVerification());
      return;
    }

    if (this.isSubmitting()) return;
    this.clearMessages();

    const trimmedName = this.name().trim();
    const trimmedEmail = this.email().trim().toLowerCase();
    const rawPassword = this.password();

    if (mode === 'register' && !trimmedName) {
      this.errorMessage.set('Введіть ваше ім’я.');
      return;
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      this.errorMessage.set('Введіть коректну email-адресу.');
      return;
    }

    if (!rawPassword) {
      this.errorMessage.set('Введіть пароль.');
      return;
    }

    if (mode === 'register') {
      if (rawPassword.length < 6) {
        this.errorMessage.set('Пароль має містити щонайменше 6 символів.');
        return;
      }
      if (rawPassword !== this.confirmPassword()) {
        this.errorMessage.set('Паролі не збігаються.');
        return;
      }
    }

    this.isSubmitting.set(true);

    if (mode === 'login') {
      this.httpAuth
        .login(trimmedEmail, rawPassword)
        .pipe(finalize(() => this.isSubmitting.set(false)))
        .subscribe({
          next: () => {
            this.resetAllFields();
            this.resetTransientState();
            this.httpAuth.closeModal();
          },
          error: (err: AuthErrorLike) => {
            this.errorMessage.set(this.extractErrorMessage(err, 'Помилка автентифікації.'));
          },
        });
      return;
    }

    this.httpAuth
      .register(trimmedName, trimmedEmail, rawPassword)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (user) => {
          const modeFromService: EmailVerificationMode = this.httpAuth.verificationMode();
          const isVerified = Boolean((user as { emailVerified?: boolean } | null)?.emailVerified);
          const serviceRequires = this.httpAuth.requiresEmailVerification();
          const requiresVerification =
            modeFromService !== 'disabled' && (serviceRequires ?? !isVerified);

          this.verificationMode.set(modeFromService);
          this.password.set('');
          this.confirmPassword.set('');
          this.showPassword.set(false);
          this.showConfirmPassword.set(false);

          if (!requiresVerification) {
            this.resetAllFields();
            this.resetTransientState();
            this.httpAuth.closeModal();
            return;
          }

          this.pendingEmail.set(trimmedEmail);
          this.verificationCode.set('');

          if (modeFromService === 'stub') {
            this.infoMessage.set(
              'OTP-логіка активна на бекенді, але жива розсилка листів тимчасово на паузі (очікується підключення домену).'
            );
          } else {
            this.infoMessage.set('Ми надіслали код підтвердження на вашу пошту.');
            this.startResendCooldown(60);
          }

          this.httpAuth.openModal('verify-email');
        },
        error: (err: AuthErrorLike) => {
          this.errorMessage.set(this.extractErrorMessage(err, 'Не вдалося зареєструватися.'));
        },
      });
  }

  requestPasswordReset(): void {
    if (this.isSubmitting()) return;
    this.clearMessages();

    const trimmedEmail = this.email().trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      this.errorMessage.set('Введіть коректну email-адресу.');
      return;
    }

    this.isSubmitting.set(true);
    this.httpAuth
      .forgotPassword(trimmedEmail)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (res) => {
          const msg = res?.message || 'Якщо акаунт існує, код відновлення підготовлено.';
          this.pendingEmail.set(trimmedEmail);
          this.switchMode('reset-password');
          this.infoMessage.set(msg);
        },
        error: (err: AuthErrorLike) => {
          this.errorMessage.set(
            this.extractErrorMessage(err, 'Не вдалося надіслати запит на відновлення.')
          );
        },
      });
  }

  confirmPasswordReset(): void {
    if (this.isSubmitting()) return;
    this.clearMessages();

    const targetEmail =
      this.pendingEmail().trim().toLowerCase() || this.email().trim().toLowerCase();
    const code = this.resetCode().trim();
    const nextPass = this.newPassword();

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      this.errorMessage.set('Вкажіть коректний email.');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      this.errorMessage.set('Введіть 6-значний код відновлення.');
      return;
    }
    if (nextPass.length < 6) {
      this.errorMessage.set('Новий пароль має містити щонайменше 6 символів.');
      return;
    }
    if (nextPass !== this.confirmNewPassword()) {
      this.errorMessage.set('Паролі не збігаються.');
      return;
    }

    this.isSubmitting.set(true);
    this.httpAuth
      .resetPassword(targetEmail, code, nextPass)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (res) => {
          const msg = res?.message || 'Пароль оновлено. Увійдіть з новим паролем.';
          this.email.set(targetEmail);
          this.password.set('');
          this.resetCode.set('');
          this.newPassword.set('');
          this.confirmNewPassword.set('');
          this.switchMode('login');
          this.infoMessage.set(msg);
        },
        error: (err: AuthErrorLike) => {
          this.errorMessage.set(this.extractErrorMessage(err, 'Не вдалося оновити пароль.'));
        },
      });
  }

  verifyCode(forceDemoStub = false): void {
    if (this.isSubmitting()) return;
    this.clearMessages();

    const targetEmail =
      this.pendingEmail().trim().toLowerCase() || this.email().trim().toLowerCase();
    const code = this.verificationCode().trim();
    const useStub = forceDemoStub || this.isStubVerification();

    if (!targetEmail) {
      this.errorMessage.set('Не вказано email для підтвердження.');
      return;
    }
    if (!useStub && !/^\d{6}$/.test(code)) {
      this.errorMessage.set('Введіть 6-значний код з email.');
      return;
    }

    this.isSubmitting.set(true);
    this.httpAuth
      .verifyEmail(targetEmail, useStub ? 'stub-demo' : code)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => {
          this.resetAllFields();
          this.resetTransientState();
          this.clearCooldown();
          this.resendCooldown.set(0);
          this.httpAuth.closeModal();
        },
        error: (err: AuthErrorLike) => {
          this.errorMessage.set(this.extractErrorMessage(err, 'Не вдалося підтвердити email.'));
        },
      });
  }

  resendCode(): void {
    if (this.isSubmitting() || this.resendCooldown() > 0 || this.isStubVerification()) return;

    const targetEmail =
      this.pendingEmail().trim().toLowerCase() || this.email().trim().toLowerCase();
    if (!targetEmail) {
      this.errorMessage.set('Не вказано email для повторної надсилки.');
      return;
    }

    this.clearMessages();
    this.isSubmitting.set(true);

    this.httpAuth
      .resendVerificationCode(targetEmail)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => {
          this.infoMessage.set('Новий код надіслано.');
          this.startResendCooldown(60);
        },
        error: (err: AuthErrorLike) => {
          this.errorMessage.set(
            this.extractErrorMessage(err, 'Не вдалося надіслати код повторно.')
          );
        },
      });
  }

  private extractErrorMessage(err: AuthErrorLike | null | undefined, fallback: string): string {
    const raw =
      typeof err?.error === 'string'
        ? err.error
        : err?.error?.message || err?.message || '';

    const cleaned = raw
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) return fallback;
    if (/cannot post \/api\/auth\//i.test(cleaned)) {
      return 'Функція відновлення пароля ще не розгорнута на сервері (демо-режим).';
    }
    if (cleaned.length > 180) {
      return fallback;
    }
    return cleaned;
  }

  private startResendCooldown(seconds: number): void {
    this.clearCooldown();
    this.resendCooldown.set(seconds);

    this.cooldownTimer = setInterval(() => {
      const next = this.resendCooldown() - 1;
      if (next <= 0) {
        this.clearCooldown();
        this.resendCooldown.set(0);
      } else {
        this.resendCooldown.set(next);
      }
    }, 1000);
  }

  private clearCooldown(): void {
    if (this.cooldownTimer !== null) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
  }

  private resetAllFields(): void {
    this.name.set('');
    this.email.set('');
    this.password.set('');
    this.confirmPassword.set('');
    this.pendingEmail.set('');
    this.verificationCode.set('');
    this.resetCode.set('');
    this.newPassword.set('');
    this.confirmNewPassword.set('');
  }

  private resetTransientState(): void {
    this.clearMessages();
    this.showPassword.set(false);
    this.showConfirmPassword.set(false);
    this.showNewPassword.set(false);
  }
}
