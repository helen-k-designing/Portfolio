import {
  Directive,
  effect,
  inject,
  input,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';
import { RolePermissions, UserRole } from './auth.models';
import { HttpAuthService } from './http-auth.service';

@Directive({
  selector: '[appHasRole]',
  standalone: true,
})
export class HasRoleDirective {
  private readonly auth = inject(HttpAuthService);
  private readonly templateRef = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);

  readonly appHasRole = input<UserRole | UserRole[] | null>(null);
  readonly appHasRolePermissions = input<(keyof RolePermissions)[]>([]);
  readonly appHasRoleRequireAll = input<boolean>(false);

  private isRendered = false;

  constructor() {
    effect(() => {
      const allowedRoles = this.normalizeRoles(this.appHasRole());
      const requiredPerms = this.appHasRolePermissions();
      const requireAll = this.appHasRoleRequireAll();

      const currentRole = this.auth.currentRole();
      const perms = this.auth.permissions();

      const rolesMatch =
        allowedRoles.length === 0 || allowedRoles.includes(currentRole);

      const permsMatch =
        requiredPerms.length === 0
          ? true
          : requireAll
            ? requiredPerms.every((key) => perms[key])
            : requiredPerms.some((key) => perms[key]);

      const shouldShow = rolesMatch && permsMatch;

      if (shouldShow && !this.isRendered) {
        this.viewContainer.createEmbeddedView(this.templateRef);
        this.isRendered = true;
      } else if (!shouldShow && this.isRendered) {
        this.viewContainer.clear();
        this.isRendered = false;
      }
    });
  }

  private normalizeRoles(value: UserRole | UserRole[] | null): UserRole[] {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }
}
