import { HttpClient } from '@angular/common/http';
import { computed, Injectable, OnDestroy, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ModalScrollService } from '../../core/ui/modal-scroll.service';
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

export interface UpdateBlogPostInput {
  title: string;
  excerpt: string;
  category: BlogCategory | string;
  contentText: string;
  codeSnippet?: string;
  imageUrl?: string;
  tagsText?: string;
}

interface ApiListResponse<T> {
  items?: T[];
  posts?: T[];
  data?: T[];
}

interface LikeApiResponse {
  post?: BlogPost;
  likes?: number;
}

@Injectable({
  providedIn: 'root',
})
export class BlogService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly modalScroll = inject(ModalScrollService);
  private readonly storage: BlogStorageAdapter = new LocalStorageAdapter(
    BLOG_POSTS
  );

  private readonly apiBaseUrl = environment.apiBaseUrl.replace(/\/+$/, '');
  private readonly postsEndpoint = `${this.apiBaseUrl}/posts`;

  // 1. Базове сховище всіх статей та лайків
  private readonly postsSignal = signal<BlogPost[]>(BLOG_POSTS);
  private readonly likedPostIdsSignal = signal<string[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  // 2. Стан фільтрів, редагування, створення та активної статті
  readonly selectedCategory = signal<BlogCategory>('all');
  readonly searchQuery = signal<string>('');
  readonly activePost = signal<BlogPost | null>(null);
  readonly editingPostId = signal<number | string | null>(null);
  readonly isCreateModalOpen = signal<boolean>(false);

  // Чи утримує цей сервіс активне блокування скролу в ModalScrollService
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

  private get useRemoteApi(): boolean {
    return !environment.useMockBackend && Boolean(this.apiBaseUrl);
  }

  async initFromStorage(): Promise<void> {
    this.errorMessage.set(null);

    const savedLikedIds = await this.storage.getLikedIds();
    this.likedPostIdsSignal.set(savedLikedIds);

    if (this.useRemoteApi) {
      this.isLoading.set(true);
      try {
        const remotePosts = await this.fetchRemotePosts();
        this.postsSignal.set(remotePosts);
        await this.storage.savePosts(remotePosts);
        return;
      } catch {
        this.errorMessage.set(
          'Не вдалося завантажити статті з сервера. Показано локальну копію.'
        );
      } finally {
        this.isLoading.set(false);
      }
    }

    const savedPosts = await this.storage.getPosts();
    this.postsSignal.set(savedPosts);
  }

  async resetDemoData(): Promise<void> {
    await this.storage.clearAll();
    this.postsSignal.set([...BLOG_POSTS]);
    this.likedPostIdsSignal.set([]);
    this.errorMessage.set(null);
    this.resetFilters();
    this.closePost();
    this.closeCreateModal();
  }

  // 7. Перевірка чи поставив поточний гість/користувач лайк на пост
  isPostLiked(postId: number | string): boolean {
    return this.likedPostIdsSignal().includes(String(postId));
  }

  // Лайки доступні гостям та всім відвідувачам (локально + синк через POST /posts/:id/like)
  toggleLike(postId: number | string): void {
    const idKey = String(postId);
    const currentLiked = new Set(this.likedPostIdsSignal());
    const alreadyLiked = currentLiked.has(idKey);

    if (alreadyLiked) {
      currentLiked.delete(idKey);
    } else {
      currentLiked.add(idKey);
    }

    const delta: 1 | -1 = alreadyLiked ? -1 : 1;

    const updatedPosts = this.postsSignal().map((post) => {
      if (String(post.id) !== idKey) {
        return post;
      }
      const nextLikesCount = Math.max(0, (post.likes ?? 0) + delta);
      const updated = { ...post, likes: nextLikesCount };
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

    if (this.useRemoteApi) {
      void this.syncLikeToApi(postId, delta);
    }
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
  async createPost(input: CreateBlogPostInput): Promise<BlogPost> {
    this.errorMessage.set(null);
    const draftPost = this.buildPostFromInput(input);

    if (!this.useRemoteApi) {
      const updatedPosts = [draftPost, ...this.postsSignal()];
      this.postsSignal.set(updatedPosts);
      await this.storage.savePosts(updatedPosts);
      this.closeCreateModal();
      return draftPost;
    }

    const previousPosts = this.postsSignal();
    const optimisticPosts = [draftPost, ...previousPosts];
    this.postsSignal.set(optimisticPosts);

    try {
      const created = await firstValueFrom(
        this.http.post<BlogPost | { post?: BlogPost; data?: BlogPost }>(
          this.postsEndpoint,
          this.toApiPayload(draftPost),
          { withCredentials: true }
        )
      );
      const normalizedPost = this.extractSinglePost(created) ?? draftPost;
      const finalPosts = [
        normalizedPost,
        ...previousPosts.filter((p) => String(p.id) !== String(draftPost.id)),
      ];
      this.postsSignal.set(finalPosts);
      await this.storage.savePosts(finalPosts);
      this.closeCreateModal();
      return normalizedPost;
    } catch (err) {
      this.postsSignal.set(previousPosts);
      this.errorMessage.set('Не вдалося створити статтю на сервері.');
      throw err;
    }
  }

  async updatePost(
    postId: number | string,
    changes: UpdateBlogPostInput
  ): Promise<void> {
    this.errorMessage.set(null);
    const previousPosts = this.postsSignal();
    const previousActive = this.activePost();

    const updatedPosts = previousPosts.map((post) => {
      if (String(post.id) !== String(postId)) {
        return post;
      }
      return this.applyChangesToPost(post, changes);
    });

    const updatedTarget = updatedPosts.find(
      (post) => String(post.id) === String(postId)
    );

    this.postsSignal.set(updatedPosts);
    if (updatedTarget && this.activePost() && String(this.activePost()!.id) === String(postId)) {
      this.activePost.set(updatedTarget);
    }
    this.editingPostId.set(null);

    if (!this.useRemoteApi || !updatedTarget) {
      await this.storage.savePosts(updatedPosts);
      return;
    }

    try {
      const response = await firstValueFrom(
        this.http.patch<BlogPost | { post?: BlogPost; data?: BlogPost }>(
          `${this.postsEndpoint}/${encodeURIComponent(String(postId))}`,
          this.toApiPayload(updatedTarget),
          { withCredentials: true }
        )
      );
      const serverPost = this.extractSinglePost(response) ?? updatedTarget;
      const syncedPosts = this.postsSignal().map((post) =>
        String(post.id) === String(postId) ? serverPost : post
      );
      this.postsSignal.set(syncedPosts);
      if (this.activePost() && String(this.activePost()!.id) === String(postId)) {
        this.activePost.set(serverPost);
      }
      await this.storage.savePosts(syncedPosts);
    } catch (err) {
      this.postsSignal.set(previousPosts);
      this.activePost.set(previousActive);
      this.editingPostId.set(postId);
      this.errorMessage.set('Не вдалося оновити статтю на сервері.');
      throw err;
    }
  }

  async deletePost(postId: number | string): Promise<void> {
    this.errorMessage.set(null);
    const previousPosts = this.postsSignal();
    const previousActive = this.activePost();

    const updatedPosts = previousPosts.filter(
      (post) => String(post.id) !== String(postId)
    );

    this.postsSignal.set(updatedPosts);
    if (this.activePost() && String(this.activePost()!.id) === String(postId)) {
      this.closePost();
    }

    if (!this.useRemoteApi) {
      await this.storage.savePosts(updatedPosts);
      return;
    }

    try {
      await firstValueFrom(
        this.http.delete<void>(
          `${this.postsEndpoint}/${encodeURIComponent(String(postId))}`,
          { withCredentials: true }
        )
      );
      await this.storage.savePosts(updatedPosts);
    } catch (err) {
      this.postsSignal.set(previousPosts);
      this.activePost.set(previousActive);
      this.errorMessage.set('Не вдалося видалити статтю на сервері.');
      throw err;
    }
  }

  private async fetchRemotePosts(): Promise<BlogPost[]> {
    const response = await firstValueFrom(
      this.http.get<BlogPost[] | ApiListResponse<BlogPost>>(this.postsEndpoint, {
        withCredentials: true,
      })
    );

    if (Array.isArray(response)) {
      return response;
    }
    return response.items ?? response.posts ?? response.data ?? [];
  }

  private async syncLikeToApi(postId: number | string, delta: 1 | -1): Promise<void> {
    const idKey = String(postId);
    try {
      const response = await firstValueFrom(
        this.http.post<LikeApiResponse>(
          `${this.postsEndpoint}/${encodeURIComponent(idKey)}/like`,
          { delta },
          { withCredentials: true }
        )
      );

      const serverLikes =
        typeof response?.likes === 'number'
          ? Math.max(0, response.likes)
          : typeof response?.post?.likes === 'number'
            ? Math.max(0, response.post.likes)
            : null;

      if (serverLikes === null) {
        return;
      }

      const syncedPosts = this.postsSignal().map((post) => {
        if (String(post.id) !== idKey) {
          return post;
        }
        const updated = response?.post
          ? { ...response.post, likes: serverLikes }
          : { ...post, likes: serverLikes };
        if (this.activePost() && String(this.activePost()!.id) === idKey) {
          this.activePost.set(updated);
        }
        return updated;
      });

      this.postsSignal.set(syncedPosts);
      await this.storage.savePosts(syncedPosts);
    } catch {
      // Не блокуємо UX гостя, якщо бекенд тимчасово недоступний
    }
  }

  private extractSinglePost(
    payload: BlogPost | { post?: BlogPost; data?: BlogPost } | null | undefined
  ): BlogPost | null {
    if (!payload) {
      return null;
    }
    if ('id' in payload && 'title' in payload) {
      return payload;
    }
    if ('post' in payload && payload.post) {
      return payload.post;
    }
    if ('data' in payload && payload.data) {
      return payload.data;
    }
    return null;
  }

  private toApiPayload(post: BlogPost): Partial<BlogPost> {
    return {
      title: post.title,
      excerpt: post.excerpt,
      content: post.content,
      codeSnippet: post.codeSnippet,
      category: post.category,
      categoryLabel: post.categoryLabel,
      date: post.date,
      readTime: post.readTime,
      imageUrl: post.imageUrl,
      tags: post.tags,
      likes: post.likes,
    };
  }

  private buildPostFromInput(input: CreateBlogPostInput): BlogPost {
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

    return {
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
  }

  private applyChangesToPost(post: BlogPost, changes: UpdateBlogPostInput): BlogPost {
    const categoryOption = this.categories.find((c) => c.id === changes.category);
    const paragraphs = changes.contentText
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    const tags =
      changes.tagsText !== undefined
        ? changes.tagsText
            .split(',')
            .map((t) => t.replace(/^#/, '').trim())
            .filter(Boolean)
        : post.tags;

    return {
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
      imageUrl: changes.imageUrl !== undefined ? changes.imageUrl.trim() || undefined : post.imageUrl,
      tags: tags.length > 0 ? tags : post.tags,
    };
  }

  private lockBodyScroll(): void {
    if (this.isBodyScrollLocked) {
      return;
    }
    this.modalScroll.lock();
    this.isBodyScrollLocked = true;
  }

  private unlockBodyScroll(): void {
    if (!this.isBodyScrollLocked) {
      return;
    }
    this.modalScroll.unlock();
    this.isBodyScrollLocked = false;
  }
}
