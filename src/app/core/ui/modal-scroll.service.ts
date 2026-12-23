import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ModalScrollService {
  private lockCount = 0;
  private previousOverflow: string | null = null;

  lock(): void {
    if (typeof document === 'undefined') {
      return;
    }

    if (this.lockCount === 0) {
      this.previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    this.lockCount += 1;
  }

  unlock(): void {
    if (typeof document === 'undefined' || this.lockCount === 0) {
      return;
    }

    this.lockCount -= 1;

    if (this.lockCount === 0) {
      document.body.style.overflow = this.previousOverflow ?? '';
      this.previousOverflow = null;
    }
  }

  forceUnlock(): void {
    this.lockCount = 0;
    if (typeof document === 'undefined') {
      return;
    }
    document.body.style.overflow = this.previousOverflow ?? '';
    this.previousOverflow = null;
  }
}
