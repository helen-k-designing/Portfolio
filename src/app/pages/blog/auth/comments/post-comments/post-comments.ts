import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UserRole } from '../../../../../core/auth/auth.models';
import { HttpAuthService } from '../../../../../core/auth/http-auth.service';
import { CommentsService } from '../comments.service';

@Component({
  selector: 'app-post-comments',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './post-comments.html',
  styleUrl: './post-comments.css',
})
export class PostCommentsComponent {
  readonly postId = input.required<number | string>();
  readonly httpAuth = inject(HttpAuthService);

  private readonly commentsService = inject(CommentsService);

  readonly commentText = signal('');
  readonly errorMessage = signal<string | null>(null);
  readonly submittedNotice = signal(false);
  readonly isSubmitting = signal(false);

  readonly comments = computed(() =>
    this.commentsService.commentsForPost(this.postId())()
  );

  constructor() {
    effect(() => {
      this.postId();
      this.errorMessage.set(null);
      this.submittedNotice.set(false);
    });
  }

  onCommentTextChange(value: string): void {
    this.commentText.set(value);
    if (this.submittedNotice()) {
      this.submittedNotice.set(false);
    }
  }

  onSubmit(): void {
    if (this.isSubmitting()) return;

    this.errorMessage.set(null);
    this.submittedNotice.set(false);

    const user = this.httpAuth.currentUser();
    if (!user || !this.httpAuth.canComment()) {
      this.errorMessage.set('Увійдіть або зареєструйтеся, щоб залишити коментар.');
      return;
    }

    const text = this.commentText().trim();
    if (!text) {
      this.errorMessage.set('Введіть текст коментаря перед публікацією.');
      return;
    }

    this.isSubmitting.set(true);

    try {
      const authorRole: Exclude<UserRole, 'guest'> =
        user.role === 'admin' || user.role === 'developer' ? user.role : 'user';

      const added = this.commentsService.addComment(
        this.postId(),
        user.name,
        text,
        authorRole
      );

      if (!added) {
        this.errorMessage.set('Не вдалося опублікувати коментар.');
        return;
      }

      this.commentText.set('');
      this.submittedNotice.set(true);
    } finally {
      this.isSubmitting.set(false);
    }
  }

  formatRelativeTime(isoString: string): string {
    const timestamp = new Date(isoString).getTime();
    if (Number.isNaN(timestamp)) {
      return isoString;
    }

    const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSec < 60) {
      return 'щойно';
    }

    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) {
      return `${diffMin} хв тому`;
    }

    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) {
      return `${diffHours} год тому`;
    }

    return this.formatFullDate(isoString);
  }

  formatFullDate(isoString: string): string {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return isoString;
    }

    return new Intl.DateTimeFormat('uk-UA', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
}
