import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SITE_CONTACT_CONFIG } from '../contact.config';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './footer.component.html',
  styleUrls: ['./footer.component.css'],
})
export class FooterComponent {
  readonly brandName = SITE_CONTACT_CONFIG.brandName;
  readonly socials = SITE_CONTACT_CONFIG.socials.filter((item) => Boolean(item.url));
}
