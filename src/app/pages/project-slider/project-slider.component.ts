import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { GallerySlide, ProjectSliderItem } from '../gallery/gallery-sliders.data';
import { toSafeYoutubeEmbedUrl } from '../../shared/youtube.util';

export interface SliderLightboxRequest {
  project: ProjectSliderItem;
  index: number;
}

@Component({
  selector: 'app-project-slider',
  standalone: true,
  templateUrl: './project-slider.component.html',
  styleUrls: [
    './project-slider.component.css',
    './project-slider-responsive.css',
  ],
})
export class ProjectSliderComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly project = input.required<ProjectSliderItem>();
  readonly isFirstProject = input<boolean>(false);
  readonly requestFullscreen = output<SliderLightboxRequest>();

  readonly activeIndex = signal<number>(0);
  readonly isHovered = signal<boolean>(false);

  private lastProjectId: string | number | null = null;

  readonly slides = computed<GallerySlide[]>(() => this.project().slides ?? []);

  constructor() {
    effect(() => {
      const projectId = this.project().id;
      const count = this.slides().length;
      const current = this.activeIndex();

      if (this.lastProjectId !== projectId) {
        this.lastProjectId = projectId;
        if (current !== 0) {
          this.activeIndex.set(0);
        }
        return;
      }

      if (count === 0) {
        if (current !== 0) this.activeIndex.set(0);
      } else if (current >= count) {
        this.activeIndex.set(0);
      }
    });
  }

  readonly currentSlide = computed<GallerySlide | null>(() => {
    const list = this.slides();
    if (!list.length) return null;
    const safeIndex = Math.min(Math.max(this.activeIndex(), 0), list.length - 1);
    return list[safeIndex];
  });

  readonly currentMediaType = computed<'photo' | 'youtube' | 'video'>(() => {
    const slide = this.currentSlide();
    if (!slide) return 'photo';
    return this.resolveMediaType(slide);
  });

  private readonly youtubeEmbedUrl = computed<string | null>(() => {
    const slide = this.currentSlide();
    if (!slide || this.currentMediaType() !== 'youtube') return null;
    return toSafeYoutubeEmbedUrl(slide.src);
  });

  readonly safeYoutubeUrl = computed<SafeResourceUrl | null>(() => {
    const embedUrl = this.youtubeEmbedUrl();
    if (!embedUrl) return null;
    return this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl);
  });

  isVideoSlide(slide: GallerySlide): boolean {
    const type = this.resolveMediaType(slide);
    return type === 'youtube' || type === 'video';
  }

  onFocusOut(event: FocusEvent): void {
    const container = event.currentTarget as HTMLElement | null;
    const nextFocused = event.relatedTarget as Node | null;
    if (container && nextFocused && container.contains(nextFocused)) {
      return;
    }
    this.isHovered.set(false);
  }

  selectSlide(index: number): void {
    const count = this.slides().length;
    if (!count) return;
    this.activeIndex.set(((index % count) + count) % count);
  }

  next(): void {
    this.selectSlide(this.activeIndex() + 1);
  }

  prev(): void {
    this.selectSlide(this.activeIndex() - 1);
  }

  openFullscreen(): void {
    const list = this.slides();
    if (!list.length) return;
    const safeIndex = Math.min(Math.max(this.activeIndex(), 0), list.length - 1);
    this.isHovered.set(false);
    this.requestFullscreen.emit({
      project: this.project(),
      index: safeIndex,
    });
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.isHovered()) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
    ) {
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.next();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.prev();
    }
  }

  private resolveMediaType(slide: GallerySlide): 'photo' | 'youtube' | 'video' {
    if (slide.type) return slide.type;
    const lower = slide.src.toLowerCase();
    if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
    if (/\.(mp4|webm|mov)(\?|#|$)/i.test(lower)) return 'video';
    return 'photo';
  }
}
