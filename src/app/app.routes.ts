import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { roleGuard } from './core/auth/role.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/home/home.component').then((m) => m.HomeComponent),
  },
  {
    path: 'blog',
    loadComponent: () =>
      import('./pages/blog/blog.component').then((m) => m.BlogComponent),
  },
  {
    path: 'blog/manage',
    loadComponent: () =>
      import('./pages/blog/blog.component').then((m) => m.BlogComponent),
    canActivate: [authGuard, roleGuard],
    data: { roles: ['admin', 'developer'], permissions: ['canManagePosts'] },
  },
  {
    path: 'blog/:id',
    loadComponent: () =>
      import('./pages/blog-detail/blog-detail.component').then(
        (m) => m.BlogDetailComponent
      ),
  },
  {
    path: 'gallery',
    loadComponent: () =>
      import('./pages/gallery/gallery.component').then((m) => m.GalleryComponent),
  },
  {
    path: 'about',
    loadComponent: () =>
      import('./pages/about/about.component').then((m) => m.AboutComponent),
  },
  {
    path: 'contact',
    loadComponent: () =>
      import('./pages/contact/contact.component').then((m) => m.ContactComponent),
  },

  // Тимчасові маршрути під гарди (доки немає окремих сторінок)
  {
    path: 'login',
    redirectTo: 'blog',
    pathMatch: 'full',
  },
  {
    path: 'forbidden',
    redirectTo: 'blog',
    pathMatch: 'full',
  },

  { path: '**', redirectTo: '' },
];
