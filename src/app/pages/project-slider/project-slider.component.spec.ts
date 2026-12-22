import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, beforeEach, it, expect } from 'vitest';
import { ProjectSliderComponent } from './project-slider.component';
import { PROJECT_SLIDERS, ProjectSliderItem } from '../gallery/gallery-sliders.data';

describe('ProjectSliderComponent', () => {
  let fixture: ComponentFixture<ProjectSliderComponent>;
  let component: ProjectSliderComponent;

  const motakoProject = PROJECT_SLIDERS.find((item) => item.id === 'motako')!;
  const collegeProject = PROJECT_SLIDERS.find((item) => item.id === 'college')!;

  const customProject: ProjectSliderItem = {
    id: 'custom-mix',
    title: 'Мікс медіа',
    slides: [
      {
        src: './assets/images/img1.jpeg',
        thumb: './assets/images/img1.jpeg',
        alt: 'Фото 1',
      },
      {
        src: 'https://youtu.be/dQw4w9WgXcQ',
        thumb: './assets/images/poster1.jpeg',
        alt: 'YouTube коротке посилання',
      },
      {
        src: './assets/videos/demo.mp4',
        thumb: './assets/images/poster1.jpeg',
        alt: 'Локальне відео',
      },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectSliderComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ProjectSliderComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('project', customProject);
    fixture.detectChanges();
  });

  it('should render project title and cycle slides with next and prev', () => {
    const titleEl = fixture.nativeElement.querySelector('.slider-title') as HTMLElement;
    expect(titleEl.textContent?.trim()).toBe('Мікс медіа');

    component.next();
    expect(component.activeIndex()).toBe(1);
    expect(component.currentMediaType()).toBe('youtube');

    component.prev();
    component.prev();
    expect(component.activeIndex()).toBe(2);
    expect(component.currentMediaType()).toBe('video');
  });

  it('should reset activeIndex when project id changes', () => {
    component.selectSlide(2);
    expect(component.activeIndex()).toBe(2);

    fixture.componentRef.setInput('project', motakoProject);
    fixture.detectChanges();

    expect(component.activeIndex()).toBe(0);
    expect(component.slides()).toHaveLength(11);
  });

  it('should clamp activeIndex if slides shrink within the same project id', () => {
    component.selectSlide(2);
    expect(component.activeIndex()).toBe(2);

    fixture.componentRef.setInput('project', {
      ...customProject,
      slides: [customProject.slides[0]],
    });
    fixture.detectChanges();

    expect(component.activeIndex()).toBe(0);
    expect(fixture.nativeElement.querySelector('.prev-btn')).toBeNull();
    expect(fixture.nativeElement.querySelector('.next-btn')).toBeNull();
  });

  it('should keep isHovered on internal focusout and clear when focus leaves container', () => {
    const section = fixture.nativeElement.querySelector('section') as HTMLElement;
    const nextBtn = fixture.nativeElement.querySelector('.next-btn') as HTMLElement;

    component.isHovered.set(true);
    section.dispatchEvent(
      new FocusEvent('focusout', { relatedTarget: nextBtn, bubbles: true }),
    );
    expect(component.isHovered()).toBe(true);

    section.dispatchEvent(
      new FocusEvent('focusout', { relatedTarget: document.body, bubbles: true }),
    );
    expect(component.isHovered()).toBe(false);
  });

  it('should navigate with arrow keys only when hovered and outside form/editable elements', () => {
    component.isHovered.set(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(component.activeIndex()).toBe(1);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    expect(component.activeIndex()).toBe(0);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    expect(component.activeIndex()).toBe(0);
    input.remove();
  });

  it('should normalize YouTube embed url for college project slide', () => {
    fixture.componentRef.setInput('project', collegeProject);
    fixture.detectChanges();

    const thumbButtons = fixture.nativeElement.querySelectorAll('.thumb-btn') as NodeListOf<HTMLButtonElement>;
    expect(thumbButtons).toHaveLength(5);

    thumbButtons[4].click();
    fixture.detectChanges();

    expect(component.currentMediaType()).toBe('youtube');
    const iframe = fixture.nativeElement.querySelector('iframe.main-youtube') as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe?.title).toBe('Відеопрев’ю — Співпраця з Коледжем');
  });

  it('should emit requestFullscreen on expand click and photo keyboard activation', () => {
    const emitted: Array<{ project: ProjectSliderItem; index: number }> = [];
    component.requestFullscreen.subscribe((payload) => emitted.push(payload));

    const photo = fixture.nativeElement.querySelector('.main-photo') as HTMLElement;
    photo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    component.selectSlide(1);
    fixture.detectChanges();

    const expandBtn = fixture.nativeElement.querySelector('.expand-btn') as HTMLButtonElement;
    expandBtn.click();

    expect(emitted).toHaveLength(2);
    expect(emitted[0]).toEqual({ project: customProject, index: 0 });
    expect(emitted[1]).toEqual({ project: customProject, index: 1 });
  });
});
