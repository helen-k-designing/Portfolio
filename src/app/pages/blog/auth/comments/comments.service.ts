import { computed, Injectable, signal } from '@angular/core';
import { BlogComment } from '../../blog.model';
import { UserRole } from '../../../../core/auth/auth.models';

const STORAGE_KEY = 'helen_k_blog_comments_v1';
const CLEARED_FLAG_KEY = 'helen_k_blog_comments_cleared_v1';

@Injectable({
  providedIn: 'root',
})
export class CommentsService {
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
      this.clearFlag(CLEARED_FLAG_KEY);
      this.saveToStorage(updated);
      return updated;
    });

    return true;
  }

  clearAll(): void {
    this.commentsSignal.set([]);
    this.removeStorage(STORAGE_KEY);
    this.setFlag(CLEARED_FLAG_KEY);
  }

  resetToInitial(): void {
    this.commentsSignal.set([]);
    this.clearFlag(CLEARED_FLAG_KEY);
    this.removeStorage(STORAGE_KEY);
  }

  private normalizeComment(raw: unknown): BlogComment | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const item = raw as Record<string, unknown>;
    const authorName =
      typeof item['authorName'] === 'string' && item['authorName'].trim()
        ? item['authorName'].trim()
        : typeof item['author'] === 'string' && item['author'].trim()
          ? item['author'].trim()
          : null;

    const text = typeof item['text'] === 'string' ? item['text'] : null;
    const postId = item['postId'];
    const id = item['id'];
    const createdAt =
      typeof item['createdAt'] === 'string' && item['createdAt']
        ? item['createdAt']
        : new Date().toISOString();

    if (
      (typeof id !== 'string' && typeof id !== 'number') ||
      (typeof postId !== 'string' && typeof postId !== 'number') ||
      !authorName ||
      text === null
    ) {
      return null;
    }

    const roleRaw = item['authorRole'];
    const authorRole: Exclude<UserRole, 'guest'> =
      roleRaw === 'admin' || roleRaw === 'developer' || roleRaw === 'user'
        ? roleRaw
        : 'user';

    return {
      id: String(id),
      postId,
      authorName,
      authorRole,
      text,
      createdAt,
    };
  }

  private loadInitialComments(): BlogComment[] {
    if (typeof localStorage === 'undefined') {
      return [];
    }

    try {
      if (localStorage.getItem(CLEARED_FLAG_KEY) === '1') {
        return [];
      }

      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return [];
      }

      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed
        .map((entry) => this.normalizeComment(entry))
        .filter((entry): entry is BlogComment => entry !== null);
    } catch {
      return [];
    }
  }

  private saveToStorage(items: BlogComment[]): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ігноруємо помилки сховища
    }
  }

  private removeStorage(key: string): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.removeItem(key);
    } catch {
      // Ігноруємо помилки сховища
    }
  }

  private setFlag(key: string): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(key, '1');
    } catch {
      // Ігноруємо помилки сховища
    }
  }

  private clearFlag(key: string): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.removeItem(key);
    } catch {
      // Ігноруємо помилки сховища
    }
  }
}
