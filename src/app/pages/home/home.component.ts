import {
  Component,
  OnInit,
  AfterViewInit,
  OnDestroy,
  HostListener,
  inject,
  signal,
  computed,
} from '@angular/core';
import { CommonModule, ViewportScroller } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ChatModalComponent } from '../../chat-modal/chat-modal.component';
import { PROJECT_SLIDERS, ProjectSliderItem } from '../gallery/gallery-sliders.data';
import { BlogService } from '../blog/blog.service';
import { toSafeYoutubeEmbedUrl } from '../../shared/youtube.util';
import { ModalScrollService } from '../../core/ui/modal-scroll.service';

type SlideMediaType = 'image' | 'video' | 'youtube';

interface FlexibleSlide {
  type?: string;
  src?: string;
  thumb?: string;
  poster?: string;
  alt?: string;
  title?: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, ChatModalComponent],
  templateUrl: './home.component.html',
  styleUrls: [
    '../../shared/page-header.css',
    './home.component.css',
    './home-projects.css',
    './home-responsive.css',
  ],
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly viewportScroller = inject(ViewportScroller);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly modalScroll = inject(ModalScrollService);
  readonly blogService = inject(BlogService);

  isChatOpen = signal(false);
  readonly sliders = signal<ProjectSliderItem[]>(PROJECT_SLIDERS);
  readonly recentProjects = computed(() => this.sliders().slice(0, 3));

  readonly activeProject = signal<ProjectSliderItem | null>(null);
  readonly activeSlideIndex = signal<number>(0);
  private isPreviewLocked = false;

  readonly activeSlides = computed<FlexibleSlide[]>(() => {
    const proj = this.activeProject() as
      | (ProjectSliderItem & { slides?: FlexibleSlide[]; items?: FlexibleSlide[] })
      | null;
    if (!proj) return [];
    return proj.slides ?? proj.items ?? [];
  });

  readonly currentModalSlide = computed<FlexibleSlide | null>(() => {
    const list = this.activeSlides();
    if (!list.length) return null;
    const idx = Math.max(0, Math.min(this.activeSlideIndex(), list.length - 1));
    return list[idx];
  });

  readonly currentSlideMediaType = computed<SlideMediaType>(() => {
    const slide = this.currentModalSlide();
    if (!slide) return 'image';
    return this.detectMediaType(slide);
  });

  readonly safeYoutubeUrl = computed<SafeResourceUrl | null>(() => {
    const slide = this.currentModalSlide();
    if (!slide || this.detectMediaType(slide) !== 'youtube') return null;

    const rawUrl = slide.src || '';
    const embedUrl = toSafeYoutubeEmbedUrl(rawUrl, { rel: 0 });
    return embedUrl ? this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl) : null;
  });

  ngOnInit(): void {
    this.viewportScroller.scrollToPosition([0, 0]);
    window.scrollTo(0, 0);
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      this.viewportScroller.scrollToPosition([0, 0]);
      window.scrollTo(0, 0);
    }, 0);
  }

  ngOnDestroy(): void {
    this.unlockPreviewScroll();
  }

  private detectMediaType(slide: FlexibleSlide): SlideMediaType {
    const rawType = (slide.type || '').toLowerCase();
    const src = (slide.src || '').toLowerCase();

    if (
      rawType === 'youtube' ||
      src.includes('youtube.com') ||
      src.includes('youtu.be')
    ) {
      return 'youtube';
    }

    if (
      rawType === 'video' ||
      src.endsWith('.mp4') ||
      src.endsWith('.webm') ||
      src.endsWith('.ogg') ||
      src.endsWith('.mov')
    ) {
      return 'video';
    }

    return 'image';
  }

  getPreviewUrl(project: ProjectSliderItem): string {
    const p = project as ProjectSliderItem & {
      cover?: string;
      image?: string;
      thumb?: string;
      slides?: FlexibleSlide[];
    };
    const first = p.slides?.[0];
    return first?.thumb || first?.poster || first?.src || p.cover || p.image || p.thumb || '';
  }

  getProjectLabel(project: ProjectSliderItem): string {
    const p = project as ProjectSliderItem & {
      title?: string;
      partner?: string;
      collaboration?: string;
      subtitle?: string;
    };
    const partner = p.partner || p.collaboration;
    if (p.title && partner) {
      return `${p.title} · ${partner}`;
    }
    return p.title || partner || p.subtitle || 'Проєкт';
  }

  openProjectPreview(project: ProjectSliderItem): void {
    this.activeProject.set(project);
    this.activeSlideIndex.set(0);
    this.lockPreviewScroll();
  }

  closeProjectPreview(): void {
    this.activeProject.set(null);
    this.activeSlideIndex.set(0);
    this.unlockPreviewScroll();
  }

  prevSlide(): void {
    const total = this.activeSlides().length;
    if (!total) return;
    this.activeSlideIndex.update((i) => (i - 1 + total) % total);
  }

  nextSlide(): void {
    const total = this.activeSlides().length;
    if (!total) return;
    this.activeSlideIndex.update((i) => (i + 1) % total);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.activeProject()) {
      this.closeProjectPreview();
    }
  }

  private lockPreviewScroll(): void {
    if (this.isPreviewLocked) return;
    this.modalScroll.lock();
    this.isPreviewLocked = true;
  }

  private unlockPreviewScroll(): void {
    if (!this.isPreviewLocked) return;
    this.modalScroll.unlock();
    this.isPreviewLocked = false;
  }
}
