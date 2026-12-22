import { BlogComment, BlogPost } from '../blog.model';

export interface BlogStorageAdapter {
  getPosts(): Promise<BlogPost[]>;
  savePosts(posts: BlogPost[]): Promise<void>;
  getLikedIds(): Promise<string[]>;
  saveLikedIds(ids: string[]): Promise<void>;
  getComments(postId?: string | number): Promise<BlogComment[]>;
  addComment(comment: Omit<BlogComment, 'id' | 'createdAt'>): Promise<BlogComment>;
  clearAll(): Promise<void>;
}

const POSTS_STORAGE_KEY = 'helen_k_blog_posts_v1';
const LIKED_IDS_STORAGE_KEY = 'helen_k_blog_liked_ids_v1';
const COMMENTS_STORAGE_KEY = 'helen_k_blog_comments_v1';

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

  async getComments(postId?: string | number): Promise<BlogComment[]> {
    const all = this.readAllComments();
    if (postId === undefined) {
      return all;
    }
    return all.filter((comment) => String(comment.postId) === String(postId));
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
    this.writeStorage(COMMENTS_STORAGE_KEY, JSON.stringify(updated));
    return nextComment;
  }

  async clearAll(): Promise<void> {
    this.removeStorage(POSTS_STORAGE_KEY);
    this.removeStorage(LIKED_IDS_STORAGE_KEY);
    this.removeStorage(COMMENTS_STORAGE_KEY);
  }

  private readAllComments(): BlogComment[] {
    const raw = this.readStorage(COMMENTS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    try {
      const parsed = JSON.parse(raw) as BlogComment[];
      return Array.isArray(parsed) ? parsed : [];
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