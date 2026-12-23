import type { UserRole } from '../../core/auth/auth.models';

export type { AuthUser, UserRole } from '../../core/auth/auth.models';

export type BlogCategory = 'all' | 'frontend' | 'design' | 'career';

export type AuthenticatedRole = Exclude<UserRole, 'guest'>;

export interface BlogComment {
  id: string;
  postId: number | string;
  authorName: string;
  authorRole: AuthenticatedRole;
  text: string;
  createdAt: string; // ISO string для точного відображення часу публікації
}

export interface BlogPost {
  id: number | string;
  title: string;
  excerpt: string;
  content: string[];
  codeSnippet?: string;
  category: Exclude<BlogCategory, 'all'> | string;
  categoryLabel: string;
  date: string;
  readTime: string;
  imageUrl?: string;
  tags: string[];
  likes: number;
  authorId?: string;
  author?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BlogPostApiResponse {
  post: BlogPost;
}

export interface BlogCoverUploadResponse {
  imageUrl: string;
  mimeType: string;
  size: number;
}
