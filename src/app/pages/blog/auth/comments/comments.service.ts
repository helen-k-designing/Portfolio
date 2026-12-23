import { computed, Injectable, signal } from '@angular/core';
import { BlogComment } from '../../blog.model';
import { UserRole } from '../../../../core/auth/auth.models';
import { LocalStorageAdapter } from '../../data/local-storage.adapter';

@Injectable({
  providedIn: 'root',
})
export class CommentsService {
  private readonly storage = new LocalStorageAdapter();
  private readonly commentsSignal = signal<BlogComment[]>(this.loadInitialComments());

  readonly allComments = this.commentsSignal.asReadonly();

  commentsForPost(postId: number | string) {
    return computed(() =>
      this.commentsSignal().filter((comment) => String(comment.postId) === String(postId))
    );
  }

  addComment(
    postId: number | string,
    authorName: string,
    text: string,
    authorRole: Exclude<UserRole, 'guest'> = 'user',
    idGenerator: () => string = () =>
      `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  ): boolean {
    const cleanAuthor = authorName.trim();
    const cleanText = text.trim();

    if (!cleanAuthor || !cleanText) {
      return false;
    }

    const newComment: BlogComment = {
      id: idGenerator(),
      postId,
      authorName: cleanAuthor,
      authorRole,
      text: cleanText,
      createdAt: new Date().toISOString(),
    };

    this.commentsSignal.update((current) => {
      const updated = [newComment, ...current];
      void this.storage.saveComments(updated);
      return updated;
    });

    return true;
  }

  clearAll(): void {
    this.commentsSignal.set([]);
    void this.storage.clearAll();
  }

  resetToInitial(): void {
    this.commentsSignal.set([]);
    void this.storage.resetComments();
  }

  private loadInitialComments(): BlogComment[] {
    return this.storage.getCommentsSync();
  }
}
