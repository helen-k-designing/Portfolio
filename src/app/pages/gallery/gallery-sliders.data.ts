export type SlideMediaType = 'photo' | 'youtube' | 'video';

export interface GallerySlide {
  src: string;
  thumb: string;
  alt: string;
  type?: SlideMediaType;
  poster?: string;
}

export interface ProjectSliderItem {
  id: string;
  title: string;
  subtitle?: string;
  slides: GallerySlide[];
}

export const PROJECT_SLIDERS: ProjectSliderItem[] = [
  {
    id: 'motako',
    title: "Бренд MO'TAKO",
    slides: [
      { src: './assets/images/img19.jpeg', thumb: './assets/images/img19.jpeg', alt: 'Кадр 19 — Бренд MO\'TAKO' },
      { src: './assets/images/img20.jpeg', thumb: './assets/images/img20.jpeg', alt: 'Кадр 20 — Бренд MO\'TAKO' },
      { src: './assets/images/img21.jpeg', thumb: './assets/images/img21.jpeg', alt: 'Кадр 21 — Бренд MO\'TAKO' },
      { src: './assets/images/img22.jpeg', thumb: './assets/images/img22.jpeg', alt: 'Кадр 22 — Бренд MO\'TAKO' },
      { src: './assets/images/img23.jpeg', thumb: './assets/images/img23.jpeg', alt: 'Кадр 23 — Бренд MO\'TAKO' },
      { src: './assets/images/img24.jpeg', thumb: './assets/images/img24.jpeg', alt: 'Кадр 24 — Бренд MO\'TAKO' },
      { src: './assets/images/img25.jpeg', thumb: './assets/images/img25.jpeg', alt: 'Кадр 25 — Бренд MO\'TAKO' },
      { src: './assets/images/img26.jpeg', thumb: './assets/images/img26.jpeg', alt: 'Кадр 26 — Бренд MO\'TAKO' },
      { src: './assets/images/img27.jpeg', thumb: './assets/images/img27.jpeg', alt: 'Кадр 27 — Бренд MO\'TAKO' },
      { src: './assets/images/img28.jpeg', thumb: './assets/images/img28.jpeg', alt: 'Кадр 28 — Бренд MO\'TAKO' },
      { src: './assets/images/img29.jpeg', thumb: './assets/images/img29.jpeg', alt: 'Кадр 29 — Бренд MO\'TAKO' },
    ],
  },
  {
    id: 'college',
    title: 'Співпраця з Коледжем',
    slides: [
      { src: './assets/images/img1.jpeg', thumb: './assets/images/img1.jpeg', alt: 'Кадр 1 — Співпраця з Коледжем' },
      { src: './assets/images/img2.jpeg', thumb: './assets/images/img2.jpeg', alt: 'Кадр 2 — Співпраця з Коледжем' },
      { src: './assets/images/img3.jpeg', thumb: './assets/images/img3.jpeg', alt: 'Кадр 3 — Співпраця з Коледжем' },
      { src: './assets/images/img4.jpeg', thumb: './assets/images/img4.jpeg', alt: 'Кадр 4 — Співпраця з Коледжем' },
      {
        type: 'youtube',
        src: 'https://www.youtube.com/embed/lMGsHAoToi8',
        thumb: './assets/images/poster1.jpeg',
        alt: 'Відеопрев’ю — Співпраця з Коледжем',
      },
    ],
  },
  {
    id: 'errconnect',
    title: 'Співпраця з ErrConnect',
    slides: [
      { src: './assets/images/img5.jpeg', thumb: './assets/images/img5.jpeg', alt: 'Кадр 5 — Співпраця з ErrConnect' },
      { src: './assets/images/img6.jpeg', thumb: './assets/images/img6.jpeg', alt: 'Кадр 6 — Співпраця з ErrConnect' },
      { src: './assets/images/img7.jpeg', thumb: './assets/images/img7.jpeg', alt: 'Кадр 7 — Співпраця з ErrConnect' },
      { src: './assets/images/img8.jpeg', thumb: './assets/images/img8.jpeg', alt: 'Кадр 8 — Співпраця з ErrConnect' },
      { src: './assets/images/img9.jpeg', thumb: './assets/images/img9.jpeg', alt: 'Кадр 9 — Співпраця з ErrConnect' },
      { src: './assets/images/img10.jpeg', thumb: './assets/images/img10.jpeg', alt: 'Кадр 10 — Співпраця з ErrConnect' },
      { src: './assets/images/img11.jpeg', thumb: './assets/images/img11.jpeg', alt: 'Кадр 11 — Співпраця з ErrConnect' },
    ],
  },
  {
    id: 'heybecca',
    title: 'Співпраця з HeyBecca',
    slides: [
      { src: './assets/images/img12.jpeg', thumb: './assets/images/img12.jpeg', alt: 'Кадр 12 — Співпраця з HeyBecca' },
      { src: './assets/images/img13.jpeg', thumb: './assets/images/img13.jpeg', alt: 'Кадр 13 — Співпраця з HeyBecca' },
      { src: './assets/images/img14.jpeg', thumb: './assets/images/img14.jpeg', alt: 'Кадр 14 — Співпраця з HeyBecca' },
      { src: './assets/images/img15.jpeg', thumb: './assets/images/img15.jpeg', alt: 'Кадр 15 — Співпраця з HeyBecca' },
      { src: './assets/images/img16.jpeg', thumb: './assets/images/img16.jpeg', alt: 'Кадр 16 — Співпраця з HeyBecca' },
      { src: './assets/images/img17.jpeg', thumb: './assets/images/img17.jpeg', alt: 'Кадр 17 — Співпраця з HeyBecca' },
      { src: './assets/images/img18.jpeg', thumb: './assets/images/img18.jpeg', alt: 'Кадр 18 — Співпраця з HeyBecca' },
    ],
  },
];