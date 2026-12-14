import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'wasla-driver-nav',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="driver-nav" aria-label="تنقل وضع السائق">
      @for (link of links; track link.path) {
        <a [routerLink]="link.path" routerLinkActive="chosen" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page">{{ link.label }}</a>
      }
      <a class="driver-mode-link" routerLink="/account">وضع العميل</a>
    </nav>
  `,
})
export class DriverNav {
  protected readonly links = [
    { path: '/drive', label: 'لوحة السائق' }, { path: '/drive/available', label: 'الطلبات المتاحة' },
    { path: '/drive/offers', label: 'عروضي' }, { path: '/drive/current', label: 'الطلب الجاري' },
    { path: '/drive/bookings', label: 'الحجوزات' }, { path: '/drive/history', label: 'السجل' },
    { path: '/drive/finance', label: 'المالية' }, { path: '/drive/profile', label: 'ملفي' },
    { path: '/drive/notifications', label: 'الإشعارات' }, { path: '/drive/violations', label: 'المخالفات' },
    { path: '/drive/support', label: 'الدعم' },
  ];
}

