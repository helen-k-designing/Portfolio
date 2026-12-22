import { Component, HostListener, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { HttpAuthService } from '../../../core/auth/http-auth.service';

export type EmailVerificationMode = 'stub' | 'disabled' | 'live';

interface AuthServiceWithVerification extends HttpAuthService {
  verificationMode?: () => EmailVerificationMode;
  requiresEmailVerification?: () => boolean;
}

@Component({
  selector: 'app-auth-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './auth-modal.component.html',
  styleUrl: './auth-modal.component.css',
})
export class AuthModalComponent implements OnDestroy {
  private readonly httpAuth = inject(HttpAuthService) as AuthServiceWithVerification;

  readonly authModalMode = this.httpAuth.authModalMode;
  readonly name = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly pendingEmail = signal('');
  readonly verificationCode = signal('');
  readonly verificationMode = signal<EmailVerificationMode>('stub');
  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);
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

  openModal(mode: 'login' | 'register' | 'verify-email'): void {
    this.clearMessages();
    const serviceMode = this.httpAuth.verificationMode?.();
    if (serviceMode) {
      this.verificationMode.set(serviceMode);
    }
    this.httpAuth.openModal(mode);
  }

  closeModal(): void {
    if (this.isSubmitting()) return;
    this.resetTransientState();
    this.httpAuth.closeModal();
  }

  switchMode(mode: 'login' | 'register' | 'verify-email'): void {
    this.clearMessages();
    this.confirmPassword.set('');
    this.verificationCode.set('');
    this.showPassword.set(false);
    this.showConfirmPassword.set(false);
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
          error: (err: { message?: string }) => {
            this.errorMessage.set(err?.message || 'Помилка автентифікації.');
          },
        });
      return;
    }

    this.httpAuth
      .register(trimmedName, trimmedEmail, rawPassword)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (user) => {
          const modeFromService: EmailVerificationMode =
            this.httpAuth.verificationMode?.() || 'stub';
          const isVerified = Boolean((user as { emailVerified?: boolean } | null)?.emailVerified);
          const requiresVerification =
            this.httpAuth.requiresEmailVerification?.() ??
            (modeFromService !== 'disabled' && !isVerified);

          this.verificationMode.set(modeFromService);
          this.password.set('');
          this.confirmPassword.set('');
          this.showPassword.set(false);
          this.showConfirmPassword.set(false);

          if (!requiresVerification || modeFromService === 'disabled') {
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
        error: (err: { message?: string }) => {
          this.errorMessage.set(err?.message || 'Не вдалося зареєструватися.');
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
        error: (err: { message?: string }) => {
          this.errorMessage.set(err?.message || 'Не вдалося підтвердити email.');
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
        error: (err: { message?: string }) => {
          this.errorMessage.set(err?.message || 'Не вдалося надіслати код повторно.');
        },
      });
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
  }

  private resetTransientState(): void {
    this.clearMessages();
    this.showPassword.set(false);
    this.showConfirmPassword.set(false);
  }
}
