import { Component, OnInit, AfterViewInit, inject } from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { SITE_CONTACT_CONFIG } from '../../shared/contact.config';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [],
  templateUrl: './contact.component.html',
  styleUrls: [
    '../../shared/page-header.css',
    './contact.component.css',
    './contact-responsive.css',
  ],
})
export class ContactComponent implements OnInit, AfterViewInit {
  private readonly viewportScroller = inject(ViewportScroller);

  readonly email = SITE_CONTACT_CONFIG.directContact.email;
  readonly phoneDisplay = SITE_CONTACT_CONFIG.directContact.phoneDisplay;
  readonly phoneHref = SITE_CONTACT_CONFIG.directContact.phoneHref;
  readonly whatsappUrl = SITE_CONTACT_CONFIG.messengers.whatsappUrl;

  ngOnInit(): void {
    this.scrollToTop();
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.scrollToTop(), 0);
  }

  private scrollToTop(): void {
    this.viewportScroller.scrollToPosition([0, 0]);
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }
}
