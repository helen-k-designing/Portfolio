import { computed, Injectable, OnDestroy, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { BLOG_POSTS } from './blog.data';
import { BlogCategory, BlogPost } from './blog.model';
import {
  BlogStorageAdapter,
  LocalStorageAdapter,
} from './data/local-storage.adapter';

export interface BlogCategoryOption {
  id: BlogCategory;
  label: string;
}

export interface CreateBlogPostInput {
  title: string;
  excerpt: string;
  category: BlogCategory | string;
  contentText: string;
  codeSnippet?: string;
  imageUrl?: string;
  tagsText?: string;
}

@Injectable({
  providedIn: 'root',
})
export class BlogService implements OnDestroy {
  private readonly storage: BlogStorageAdapter = new LocalStorageAdapter(
    BLOG_POSTS
  );

  // 1. Базове сховище всіх статей та лайків
  private readonly postsSignal = signal<BlogPost[]>(BLOG_POSTS);
  private readonly likedPostIdsSignal = signal<string[]>([]);

  // 2. Стан фільтрів, редагування, створення та активної статті
  readonly selectedCategory = signal<BlogCategory>('all');
  readonly searchQuery = signal<string>('');
  readonly activePost = signal<BlogPost | null>(null);
  readonly editingPostId = signal<number | string | null>(null);
  readonly isCreateModalOpen = signal<boolean>(false);

  // Збережений стан overflow до блокування модалкою
  private previousBodyOverflow: string | null = null;
  private isBodyScrollLocked = false;

  // 3. Довідник категорій для кнопок-пігулок
  readonly categories: BlogCategoryOption[] = [
    { id: 'all', label: 'Усі дописи' },
    { id: 'frontend', label: 'Frontend' },
    { id: 'design', label: 'Дизайн та UI' },
    { id: 'career', label: 'Кар’єрний шлях' },
  ];

  // 4. Публічний доступ до статей та лайків
  readonly posts = this.postsSignal.asReadonly();
  readonly likedPostIds = this.likedPostIdsSignal.asReadonly();

  // 5. Перші 3 статті для карток напрямів на головній сторінці
  readonly featuredPosts = computed<BlogPost[]>(() =>
    this.postsSignal().slice(0, 3)
  );

  // 6. Відфільтровані статті за категорією та пошуковим запитом
  readonly filteredPosts = computed<BlogPost[]>(() => {
    const category = this.selectedCategory();
    const query = this.searchQuery().trim().toLowerCase();

    return this.postsSignal().filter((post) => {
      const matchesCategory = category === 'all' || post.category === category;

      if (!matchesCategory) {
        return false;
      }

      if (!query) {
        return true;
      }

      const matchesTitle = post.title.toLowerCase().includes(query);
      const matchesExcerpt = post.excerpt.toLowerCase().includes(query);
      const matchesCategoryLabel = post.categoryLabel.toLowerCase().includes(query);
      const matchesTags = post.tags.some((tag) =>
        tag.toLowerCase().includes(query)
      );

      return matchesTitle || matchesExcerpt || matchesCategoryLabel || matchesTags;
    });
  });

  constructor() {
    void this.initFromStorage();
  }

  ngOnDestroy(): void {
    this.unlockBodyScroll();
  }

  async initFromStorage(): Promise<void> {
    if (!environment.useMockBackend) {
      // Місце під майбутній запит до зовнішнього API / BaaS
    }

    const [savedPosts, savedLikedIds] = await Promise.all([
      this.storage.getPosts(),
      this.storage.getLikedIds(),
    ]);

    this.postsSignal.set(savedPosts);
    this.likedPostIdsSignal.set(savedLikedIds);
  }

  async resetDemoData(): Promise<void> {
    await this.storage.clearAll();
    this.postsSignal.set([...BLOG_POSTS]);
    this.likedPostIdsSignal.set([]);
    this.resetFilters();
    this.closePost();
    this.closeCreateModal();
  }

  // 7. Перевірка чи поставив поточний гість/користувач лайк на пост
  isPostLiked(postId: number | string): boolean {
    return this.likedPostIdsSignal().includes(String(postId));
  }

  // Лайки доступні гостям та всім відвідувачам
  toggleLike(postId: number | string): void {
    const idKey = String(postId);
    const currentLiked = new Set(this.likedPostIdsSignal());
    const alreadyLiked = currentLiked.has(idKey);

    if (alreadyLiked) {
      currentLiked.delete(idKey);
    } else {
      currentLiked.add(idKey);
    }

    const delta = alreadyLiked ? -1 : 1;
    const updatedPosts = this.postsSignal().map((post) => {
      if (String(post.id) !== idKey) {
        return post;
      }
      const nextLikes = Math.max(0, (post.likes ?? 0) + delta);
      const updated = { ...post, likes: nextLikes };
      if (this.activePost() && String(this.activePost()!.id) === idKey) {
        this.activePost.set(updated);
      }
      return updated;
    });

    const nextLikedIds = Array.from(currentLiked);
    this.likedPostIdsSignal.set(nextLikedIds);
    this.postsSignal.set(updatedPosts);

    void this.storage.saveLikedIds(nextLikedIds);
    void this.storage.savePosts(updatedPosts);
  }

  // 8. Пошук статті за id (використовується на сторінці деталей /blog/:id)
  getPostById(id: string | number | null | undefined): BlogPost | undefined {
    if (id === null || id === undefined) {
      return undefined;
    }

    const normalizedId = String(id).trim();
    if (!normalizedId) {
      return undefined;
    }

    return this.postsSignal().find((post) => String(post.id) === normalizedId);
  }

  // 9. Керування фільтрами та пошуком
  setCategory(category: BlogCategory): void {
    this.selectedCategory.set(category);
  }

  setSearchQuery(query: string): void {
    this.searchQuery.set(query);
  }

  resetFilters(): void {
    this.selectedCategory.set('all');
    this.searchQuery.set('');
  }

  // 10. Керування модалками читання та створення статті на сторінці Блогу
  openPost(post: BlogPost): void {
    this.isCreateModalOpen.set(false);
    this.editingPostId.set(null);
    this.activePost.set(post);
    this.lockBodyScroll();
  }

  closePost(): void {
    this.editingPostId.set(null);
    this.activePost.set(null);
    if (!this.isCreateModalOpen()) {
      this.unlockBodyScroll();
    }
  }

  openCreateModal(): void {
    this.editingPostId.set(null);
    this.activePost.set(null);
    this.isCreateModalOpen.set(true);
    this.lockBodyScroll();
  }

  closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
    if (!this.activePost()) {
      this.unlockBodyScroll();
    }
  }

  startEditPost(postId: number | string): void {
    this.editingPostId.set(postId);
  }

  cancelEditPost(): void {
    this.editingPostId.set(null);
  }

  // 11. Створення, редагування та видалення постів (викликається з UI лише для admin/developer)
  createPost(input: CreateBlogPostInput): BlogPost {
    const title = input.title.trim();
    const excerpt = input.excerpt.trim();
    const category = input.category || 'frontend';
    const categoryOption = this.categories.find((c) => c.id === category);
    const paragraphs = input.contentText
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    const wordsCount = paragraphs.join(' ').trim().split(/\s+/).filter(Boolean).length;
    const readMinutes = Math.max(1, Math.round(wordsCount / 180));

    const tags = (input.tagsText || '')
      .split(',')
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean);

    const formattedDate = new Intl.DateTimeFormat('uk-UA', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date());

    const imageUrl = input.imageUrl?.trim() ? input.imageUrl.trim() : undefined;
    const codeSnippet = input.codeSnippet?.trim() ? input.codeSnippet : undefined;

    const newPost: BlogPost = {
      id: `post_${Date.now()}`,
      title,
      excerpt,
      content: paragraphs.length > 0 ? paragraphs : [excerpt],
      codeSnippet,
      category,
      categoryLabel:
        categoryOption && categoryOption.id !== 'all'
          ? categoryOption.label
          : 'Frontend',
      date: formattedDate,
      readTime: `${readMinutes} хв`,
      imageUrl,
      tags: tags.length > 0 ? tags : ['Блог'],
      likes: 0,
    };

    const updatedPosts = [newPost, ...this.postsSignal()];
    this.postsSignal.set(updatedPosts);
    void this.storage.savePosts(updatedPosts);
    this.closeCreateModal();

    return newPost;
  }

  updatePost(
    postId: number | string,
    changes: {
      title: string;
      excerpt: string;
      category: BlogCategory | string;
      contentText: string;
      codeSnippet?: string;
    }
  ): void {
    const categoryOption = this.categories.find((c) => c.id === changes.category);
    const paragraphs = changes.contentText
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    const updatedPosts = this.postsSignal().map((post) => {
      if (String(post.id) !== String(postId)) {
        return post;
      }

      const updated: BlogPost = {
        ...post,
        title: changes.title.trim() || post.title,
        excerpt: changes.excerpt.trim() || post.excerpt,
        category: changes.category,
        categoryLabel:
          categoryOption && categoryOption.id !== 'all'
            ? categoryOption.label
            : post.categoryLabel,
        content: paragraphs.length > 0 ? paragraphs : post.content,
        codeSnippet: changes.codeSnippet?.trim() ? changes.codeSnippet : undefined,
      };

      if (this.activePost() && String(this.activePost()!.id) === String(postId)) {
        this.activePost.set(updated);
      }

      return updated;
    });

    this.postsSignal.set(updatedPosts);
    this.editingPostId.set(null);
    void this.storage.savePosts(updatedPosts);
  }

  deletePost(postId: number | string): void {
    const updatedPosts = this.postsSignal().filter(
      (post) => String(post.id) !== String(postId)
    );

    this.postsSignal.set(updatedPosts);
    void this.storage.savePosts(updatedPosts);

    if (this.activePost() && String(this.activePost()!.id) === String(postId)) {
      this.closePost();
    }
  }

  private lockBodyScroll(): void {
    if (typeof document === 'undefined' || this.isBodyScrollLocked) {
      return;
    }
    this.previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.isBodyScrollLocked = true;
  }

  private unlockBodyScroll(): void {
    if (typeof document === 'undefined' || !this.isBodyScrollLocked) {
      return;
    }
    document.body.style.overflow = this.previousBodyOverflow ?? '';
    this.previousBodyOverflow = null;
    this.isBodyScrollLocked = false;
  }
}
