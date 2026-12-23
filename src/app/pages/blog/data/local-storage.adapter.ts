import { BlogComment, BlogPost } from '../blog.model';
import { UserRole } from '../../../core/auth/auth.models';

export interface BlogStorageAdapter {
  getPosts(): Promise<BlogPost[]>;
  savePosts(posts: BlogPost[]): Promise<void>;
  getLikedIds(): Promise<string[]>;
  saveLikedIds(ids: string[]): Promise<void>;
  getComments(postId?: string | number): Promise<BlogComment[]>;
  saveComments(comments: BlogComment[]): Promise<void>;
  addComment(comment: Omit<BlogComment, 'id' | 'createdAt'>): Promise<BlogComment>;
  resetComments(): Promise<void>;
  clearAll(): Promise<void>;
}

const POSTS_STORAGE_KEY = 'helen_k_blog_posts_v1';
const LIKED_IDS_STORAGE_KEY = 'helen_k_blog_liked_ids_v1';
const COMMENTS_STORAGE_KEY = 'helen_k_blog_comments_v1';
const COMMENTS_CLEARED_FLAG_KEY = 'helen_k_blog_comments_cleared_v1';

export class LocalStorageAdapter implements BlogStorageAdapter {
  constructor(private readonly defaultPosts: BlogPost[] = []) {}

  async getPosts(): Promise<BlogPost[]> {
    const raw = this.readStorage(POSTS_STORAGE_KEY);
    if (!raw) {
      return [...this.defaultPosts];
    }

    try {
      const parsed = JSON.parse(raw) as BlogPost[];
      return Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : [...this.defaultPosts];
    } catch {
      return [...this.defaultPosts];
    }
  }

  async savePosts(posts: BlogPost[]): Promise<void> {
    this.writeStorage(POSTS_STORAGE_KEY, JSON.stringify(posts));
  }

  async getLikedIds(): Promise<string[]> {
    const raw = this.readStorage(LIKED_IDS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    try {
      const parsed = JSON.parse(raw) as string[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async saveLikedIds(ids: string[]): Promise<void> {
    this.writeStorage(LIKED_IDS_STORAGE_KEY, JSON.stringify(ids));
  }

  getCommentsSync(postId?: string | number): BlogComment[] {
    const all = this.readAllComments();
    if (postId === undefined) {
      return all;
    }
    return all.filter((comment) => String(comment.postId) === String(postId));
  }

  async getComments(postId?: string | number): Promise<BlogComment[]> {
    return this.getCommentsSync(postId);
  }

  async saveComments(comments: BlogComment[]): Promise<void> {
    this.removeStorage(COMMENTS_CLEARED_FLAG_KEY);
    this.writeStorage(COMMENTS_STORAGE_KEY, JSON.stringify(comments));
  }

  async addComment(
    comment: Omit<BlogComment, 'id' | 'createdAt'>
  ): Promise<BlogComment> {
    const nextComment: BlogComment = {
      ...comment,
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };

    const all = this.readAllComments();
    const updated = [nextComment, ...all];
    await this.saveComments(updated);
    return nextComment;
  }

  async resetComments(): Promise<void> {
    this.removeStorage(COMMENTS_CLEARED_FLAG_KEY);
    this.removeStorage(COMMENTS_STORAGE_KEY);
  }

  async clearAll(): Promise<void> {
    this.removeStorage(POSTS_STORAGE_KEY);
    this.removeStorage(LIKED_IDS_STORAGE_KEY);
    this.removeStorage(COMMENTS_STORAGE_KEY);
    this.writeStorage(COMMENTS_CLEARED_FLAG_KEY, '1');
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
      postId: postId as string | number,
      authorName,
      authorRole,
      text,
      createdAt,
    };
  }

  private readAllComments(): BlogComment[] {
    if (this.readStorage(COMMENTS_CLEARED_FLAG_KEY) === '1') {
      return [];
    }

    const raw = this.readStorage(COMMENTS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    try {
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

  private readStorage(key: string): string | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ігноруємо помилки квоти або обмежень браузера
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
}
