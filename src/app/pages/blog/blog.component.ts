import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, ViewportScroller } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BlogService } from './blog.service';
import { BlogPost } from './blog.model';
import { UserProfile } from '../../user-profile/user-profile';
import { PostCommentsComponent } from './auth/comments/post-comments/post-comments';
import { HttpAuthService } from '../../core/auth/http-auth.service';
import { AuthModalComponent } from './auth/auth-modal.component';
import { DeveloperPanelComponent } from './auth/developer-panel.component';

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
  private readonly viewportScroller = inject(ViewportScroller);
  private readonly destroyRef = inject(DestroyRef);
  readonly blogService = inject(BlogService);
  readonly httpAuth = inject(HttpAuthService);

  readonly isProfileModalOpen = signal(false);

  readonly canManagePosts = computed(() => this.httpAuth.canManagePosts());

  readonly editTitle = signal('');
  readonly editExcerpt = signal('');
  readonly editCategory = signal<string>('frontend');
  readonly editContent = signal('');
  readonly editCodeSnippet = signal('');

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

  ngOnInit(): void {
    this.viewportScroller.scrollToPosition([0, 0]);
    window.scrollTo(0, 0);
  }

  openProfileModal(): void {
    this.isProfileModalOpen.set(true);
  }

  closeProfileModal(): void {
    this.isProfileModalOpen.set(false);
  }

  logout(): void {
    this.isProfileModalOpen.set(false);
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

  submitCreatePost(): void {
    if (!this.canManagePosts()) {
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
    const created = this.blogService.createPost({
      title,
      category: this.createCategory(),
      excerpt,
      contentText,
      codeSnippet: this.createCodeSnippet(),
      imageUrl: this.createImageUrl(),
      tagsText: this.createTags(),
    });

    this.blogService.openPost(created);
  }

  beginEdit(post: BlogPost): void {
    if (!this.canManagePosts()) {
      return;
    }
    this.editTitle.set(post.title);
    this.editExcerpt.set(post.excerpt);
    this.editCategory.set(post.category);
    this.editContent.set(post.content.join('\n\n'));
    this.editCodeSnippet.set(post.codeSnippet ?? '');
    this.blogService.startEditPost(post.id);
  }

  saveEdit(postId: number | string): void {
    if (!this.canManagePosts()) {
      return;
    }
    this.blogService.updatePost(postId, {
      title: this.editTitle(),
      excerpt: this.editExcerpt(),
      category: this.editCategory(),
      contentText: this.editContent(),
      codeSnippet: this.editCodeSnippet(),
    });
  }

  removePost(postId: number | string): void {
    if (!this.canManagePosts()) {
      return;
    }
    this.blogService.deletePost(postId);
  }
}
