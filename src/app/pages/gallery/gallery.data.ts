export type GalleryFilter = 'all' | 'photo' | 'video';

export interface GalleryProject {
  id: string;
  title: string;
  category: string;
  type: 'photo' | 'video';
  src: string;
  poster?: string;
  description: string;
  tags: string[];
  featured?: boolean;
}

export const GALLERY_PROJECTS: GalleryProject[] = [
  {
    id: 'proj-1',
    title: 'Editorial Grid & Dark UI Concept',
    category: 'UI/UX & Frontend',
    type: 'photo',
    src: 'https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=1200&q=80',
    description: 'Композиція інтерфейсу з акцентом на типографіку, ієрархію та м’які скляні поверхні.',
    tags: ['Angular', 'UI/UX', 'Responsive'],
    featured: true,
  },
  {
    id: 'proj-2',
    title: 'Motion Preview: Interactive Cards',
    category: 'Motion & UI',
    type: 'video',
    src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    poster: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80',
    description: 'Демонстрація плавних станів наведення, переходів та адаптивної поведінки елементів.',
    tags: ['Animation', 'CSS', 'Prototype'],
  },
  {
    id: 'proj-3',
    title: 'Visual System & Color Tokens',
    category: 'Design System',
    type: 'photo',
    src: 'https://images.unsplash.com/photo-1545235617-9465d2a55698?auto=format&fit=crop&w=1200&q=80',
    description: 'Узгоджена палітра темних фіолетових відтінків, контрастність та правила масштабування.',
    tags: ['Design System', 'Tokens', 'a11y'],
  },
  {
    id: 'proj-4',
    title: 'Showreel: Layout & Viewport Flow',
    category: 'Frontend',
    type: 'video',
    src: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    poster: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1200&q=80',
    description: 'Короткий огляд поведінки сторінки на десктопі, планшеті та мобільних екранах.',
    tags: ['Signals', 'Layout', 'Mobile'],
  },
];