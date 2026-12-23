import { HttpClient } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule, ViewportScroller } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BlogService } from './blog.service';
import { BlogCoverUploadResponse, BlogPost } from './blog.model';
import { UserProfile } from '../../user-profile/user-profile';
import { PostCommentsComponent } from './auth/comments/post-comments/post-comments';
import { HttpAuthService } from '../../core/auth/http-auth.service';
import { AuthModalComponent } from './auth/auth-modal.component';
import { DeveloperPanelComponent } from './auth/developer-panel.component';

const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_COVER_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

@Component({
  selector: 'app-blog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PostCommentsComponent,
    AuthModalComponent,
    DeveloperPanelComponent,
    UserProfile,
  ],
  templateUrl: './blog.component.html',
  styleUrls: [
    '../../shared/page-header.css',
    './blog.component.css',
    './blog-controls-actions.css',
    './blog-responsive.css',
    './blog-post-modal.css',
  ],
})
export class BlogComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly viewportScroller = inject(ViewportScroller);
  private readonly destroyRef = inject(DestroyRef);
  readonly blogService = inject(BlogService);
  readonly httpAuth = inject(HttpAuthService);

  readonly canManagePosts = computed(() => this.httpAuth.canManagePosts());
  readonly isSaving = signal(false);
  readonly isUploadingCover = signal(false);
  readonly actionError = signal<string | null>(null);

  readonly editTitle = signal('');
  readonly editExcerpt = signal('');
  readonly editCategory = signal<string>('frontend');
  readonly editContent = signal('');
  readonly editCodeSnippet = signal('');
  readonly editImageUrl = signal('');
  readonly editTags = signal('');

  readonly createTitle = signal('');
  readonly createCategory = signal<string>('frontend');
  readonly createExcerpt = signal('');
  readonly createContent = signal('');
  readonly createCodeSnippet = signal('');
  readonly createImageUrl = signal('');
  readonly createTags = signal('');
  readonly createError = signal<string | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.blogService.activePost() !== null) {
        this.blogService.closePost();
      }
      if (this.blogService.isCreateModalOpen()) {
        this.blogService.closeCreateModal();
      }
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedDraft()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  ngOnInit(): void {
    this.viewportScroller.scrollToPosition([0, 0]);
    window.scrollTo(0, 0);
  }

  private hasUnsavedDraft(): boolean {
    if (this.isSaving() || this.isUploadingCover()) {
      return true;
    }

    if (this.blogService.isCreateModalOpen()) {
      return Boolean(
        this.createTitle().trim() ||
          this.createExcerpt().trim() ||
          this.createContent().trim() ||
          this.createCodeSnippet().trim() ||
          this.createImageUrl().trim() ||
          this.createTags().trim()
      );
    }

    const activePost = this.blogService.activePost();
    if (activePost && this.blogService.editingPostId() === activePost.id) {
      return (
        this.editTitle() !== activePost.title ||
        this.editExcerpt() !== activePost.excerpt ||
        this.editCategory() !== activePost.category ||
        this.editContent() !== activePost.content.join('\n\n') ||
        this.editCodeSnippet() !== (activePost.codeSnippet ?? '') ||
        this.editImageUrl() !== (activePost.imageUrl ?? '') ||
        this.editTags() !== activePost.tags.join(', ')
      );
    }

    return false;
  }

  openProfileModal(): void {
    this.httpAuth.openProfileModal();
  }

  closeProfileModal(): void {
    this.httpAuth.closeProfileModal();
  }

  logout(): void {
    this.httpAuth.closeProfileModal();
    this.blogService.closeCreateModal();
    this.httpAuth.logout().subscribe({ error: () => {} });
  }

  onLikeClick(event: Event, postId: number | string): void {
    event.stopPropagation();
    this.blogService.toggleLike(postId);
  }

  openCreatePostModal(): void {
    if (!this.canManagePosts()) {
      return;
    }
    this.createTitle.set('');
    this.createCategory.set('frontend');
    this.createExcerpt.set('');
    this.createContent.set('');
    this.createCodeSnippet.set('');
    this.createImageUrl.set('');
    this.createTags.set('');
    this.createError.set(null);
    this.blogService.openCreateModal();
  }

  closeCreatePostModal(): void {
    this.createError.set(null);
    this.blogService.closeCreateModal();
  }

  async onCoverFileSelected(event: Event, target: 'create' | 'edit'): Promise<void> {
    if (!this.canManagePosts()) {
      return;
    }

    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) {
      return;
    }

    const setTargetError = (msg: string) => {
      if (target === 'create') {
        this.createError.set(msg);
      } else {
        this.actionError.set(msg);
      }
    };

    if (!ALLOWED_COVER_TYPES.has(file.type)) {
      setTargetError('Підтримуються лише формати JPG, PNG, WEBP або GIF.');
      if (input) input.value = '';
      return;
    }

    if (file.size > MAX_COVER_SIZE_BYTES) {
      setTargetError('Розмір обкладинки не повинен перевищувати 5 МБ.');
      if (input) input.value = '';
      return;
    }

    if (environment.useMockBackend) {
      setTargetError('Завантаження файлів доступне лише з підключеним API.');
      if (input) input.value = '';
      return;
    }

    this.isUploadingCover.set(true);
    this.createError.set(null);
    this.actionError.set(null);

    try {
      const formData = new FormData();
      formData.append('cover', file);

      const apiBaseUrl = environment.apiBaseUrl.replace(/\/+$/, '');
      const res = await firstValueFrom(
        this.http.post<BlogCoverUploadResponse>(
          `${apiBaseUrl}/posts/upload-cover`,
          formData,
          { withCredentials: true }
        )
      );

      if (target === 'create') {
        this.createImageUrl.set(res.imageUrl);
      } else {
        this.editImageUrl.set(res.imageUrl);
      }
    } catch (err: unknown) {
      const message =
        (err as { error?: { message?: string } })?.error?.message ||
        'Не вдалося завантажити обкладинку.';
      setTargetError(message);
    } finally {
      this.isUploadingCover.set(false);
      if (input) {
        input.value = '';
      }
    }
  }

  async submitCreatePost(): Promise<void> {
    if (!this.canManagePosts() || this.isSaving()) {
      return;
    }

    const title = this.createTitle().trim();
    const excerpt = this.createExcerpt().trim();
    const contentText = this.createContent().trim();

    if (!title || !excerpt || !contentText) {
      this.createError.set('Заповніть заголовок, короткий опис і текст статті.');
      return;
    }

    this.createError.set(null);
    this.isSaving.set(true);

    try {
      const created = await this.blogService.createPost({
        title,
        category: this.createCategory(),
        excerpt,
        contentText,
        codeSnippet: this.createCodeSnippet(),
        imageUrl: this.createImageUrl(),
        tagsText: this.createTags(),
      });

      this.blogService.openPost(created);
    } catch (err: unknown) {
      const message =
        (err as { error?: { message?: string } })?.error?.message ||
        this.blogService.errorMessage() ||
        'Не вдалося створити статтю.';
      this.createError.set(message);
    } finally {
      this.isSaving.set(false);
    }
  }

  beginEdit(post: BlogPost): void {
    if (!this.canManagePosts()) {
      return;
    }
    this.actionError.set(null);
    this.editTitle.set(post.title);
    this.editExcerpt.set(post.excerpt);
    this.editCategory.set(post.category);
    this.editContent.set(post.content.join('\n\n'));
    this.editCodeSnippet.set(post.codeSnippet ?? '');
    this.editImageUrl.set(post.imageUrl ?? '');
    this.editTags.set(post.tags.join(', '));
    this.blogService.startEditPost(post.id);
  }

  async saveEdit(postId: number | string): Promise<void> {
    if (!this.canManagePosts() || this.isSaving()) {
      return;
    }

    this.actionError.set(null);
    this.isSaving.set(true);

    try {
      await this.blogService.updatePost(postId, {
        title: this.editTitle(),
        excerpt: this.editExcerpt(),
        category: this.editCategory(),
        contentText: this.editContent(),
        codeSnippet: this.editCodeSnippet(),
        imageUrl: this.editImageUrl(),
        tagsText: this.editTags(),
      });
    } catch (err: unknown) {
      const message =
        (err as { error?: { message?: string } })?.error?.message ||
        this.blogService.errorMessage() ||
        'Не вдалося оновити статтю.';
      this.actionError.set(message);
    } finally {
      this.isSaving.set(false);
    }
  }

  async removePost(postId: number | string): Promise<void> {
    if (!this.canManagePosts() || this.isSaving()) {
      return;
    }

    this.actionError.set(null);
    this.isSaving.set(true);

    try {
      await this.blogService.deletePost(postId);
    } catch (err: unknown) {
      const message =
        (err as { error?: { message?: string } })?.error?.message ||
        this.blogService.errorMessage() ||
        'Не вдалося видалити статтю.';
      this.actionError.set(message);
    } finally {
      this.isSaving.set(false);
    }
  }
}