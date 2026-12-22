import { Component, computed, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { GallerySlide, PROJECT_SLIDERS, ProjectSliderItem } from './gallery-sliders.data';
import {
  ProjectSliderComponent,
  SliderLightboxRequest,
} from '../project-slider/project-slider.component';
import { toSafeYoutubeEmbedUrl } from '../../shared/youtube.util';

@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [ProjectSliderComponent],
  styleUrls: [
    '../../shared/page-header.css',
    './gallery.component.css',
    '../project-slider/project-slider.component.css',
    '../project-slider/project-slider-responsive.css',
    '../project-slider/preview-lightbox.css',
  ],
  template: `
    <section class="gallery-page" aria-labelledby="gallery-main-heading">
      <header class="page-header">
        <span class="page-eyebrow">Галерея робіт</span>
        <h1 id="gallery-main-heading" class="page-title">
          Проєкти та співпраці
        </h1>
        <p class="page-subtitle">
          Обрані кейси, візуальні добірки та приклади реалізованих інтерфейсів і проєктів.
        </p>
      </header>

      @for (item of sliders(); track item.id; let isFirst = $first) {
        <app-project-slider
          [project]="item"
          [isFirstProject]="isFirst"
          (requestFullscreen)="openLightbox($event)"
        />
      }
    </section>

    @if (lightboxProject(); as proj) {
      @if (currentLightboxSlide(); as slide) {
        <div
          class="preview-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="slide.alt || proj.title || 'Перегляд на весь екран'"
          (click)="closeLightbox()">
          <button
            type="button"
            class="preview-lightbox-close"
            aria-label="Закрити повноекранний перегляд"
            (click)="$event.stopPropagation(); closeLightbox()">
            ×
          </button>

          @if (lightboxSlides().length > 1) {
            <button
              type="button"
              class="preview-lightbox-nav preview-lightbox-prev"
              aria-label="Попередній кадр"
              (click)="$event.stopPropagation(); prevLightbox()">
              ❮
            </button>
          }

          <div class="preview-lightbox-stage" (click)="$event.stopPropagation()">
            @switch (currentLightboxMediaType()) {
              @case ('youtube') {
                @if (safeLightboxYoutubeUrl(); as url) {
                  <iframe
                    class="preview-lightbox-youtube"
                    [src]="url"
                    [title]="slide.alt || proj.title || 'YouTube відео'"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowfullscreen>
                  </iframe>
                }
              }
              @case ('video') {
                <video
                  class="preview-lightbox-video"
                  [src]="slide.src"
                  [poster]="slide.poster || ''"
                  controls
                  playsinline
                  preload="metadata">
                </video>
              }
              @default {
                <img
                  class="preview-lightbox-image"
                  [src]="slide.src"
                  [alt]="slide.alt"
                  decoding="async"
                />
              }
            }

            <div class="preview-lightbox-caption">
              <span class="preview-lightbox-title">{{ proj.title }}</span>
              @if (lightboxSlides().length > 1) {
                <span class="preview-lightbox-counter">
                  {{ lightboxIndex() + 1 }} / {{ lightboxSlides().length }}
                </span>
              }
            </div>
          </div>

          @if (lightboxSlides().length > 1) {
            <button
              type="button"
              class="preview-lightbox-nav preview-lightbox-next"
              aria-label="Наступний кадр"
              (click)="$event.stopPropagation(); nextLightbox()">
              ❯
            </button>
          }
        </div>
      }
    }
  `,
})
export class GalleryComponent {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);

  readonly sliders = signal<ProjectSliderItem[]>(PROJECT_SLIDERS);
  readonly lightboxProject = signal<ProjectSliderItem | null>(null);
  readonly lightboxIndex = signal<number>(0);

  private previousBodyOverflow: string | null = null;
  private isBodyScrollLocked = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.unlockBodyScroll();
    });
  }

  readonly lightboxSlides = computed<GallerySlide[]>(() => this.lightboxProject()?.slides ?? []);

  readonly currentLightboxSlide = computed<GallerySlide | null>(() => {
    const list = this.lightboxSlides();
    if (!list.length) return null;
    const safeIdx = Math.min(Math.max(this.lightboxIndex(), 0), list.length - 1);
    return list[safeIdx];
  });

  readonly currentLightboxMediaType = computed<'photo' | 'youtube' | 'video'>(() => {
    const slide = this.currentLightboxSlide();
    if (!slide) return 'photo';
    if (slide.type) return slide.type;
    const lower = slide.src.toLowerCase();
    if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
    if (lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.mov')) return 'video';
    return 'photo';
  });

  readonly safeLightboxYoutubeUrl = computed<SafeResourceUrl | null>(() => {
    const slide = this.currentLightboxSlide();
    if (!slide || this.currentLightboxMediaType() !== 'youtube') return null;
    const embedUrl = toSafeYoutubeEmbedUrl(slide.src);
    return embedUrl ? this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl) : null;
  });

  openLightbox(event: SliderLightboxRequest): void {
    this.lightboxProject.set(event.project);
    this.lightboxIndex.set(event.index);
    this.lockBodyScroll();
  }

  closeLightbox(): void {
    this.lightboxProject.set(null);
    this.lightboxIndex.set(0);
    this.unlockBodyScroll();
  }

  selectLightboxSlide(index: number): void {
    const count = this.lightboxSlides().length;
    if (!count) return;
    this.lightboxIndex.set(((index % count) + count) % count);
  }

  nextLightbox(): void {
    this.selectLightboxSlide(this.lightboxIndex() + 1);
  }

  prevLightbox(): void {
    this.selectLightboxSlide(this.lightboxIndex() - 1);
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.lightboxProject()) return;
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeLightbox();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextLightbox();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.prevLightbox();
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
