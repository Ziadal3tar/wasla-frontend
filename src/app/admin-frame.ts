import {Devices} from './devices';
import { NgTemplateOutlet } from '@angular/common';
import {AccountService} from './account.service';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'wasla-admin-frame',
  imports: [Devices,NgTemplateOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="admin-shell">
      <aside class="admin-rail">
        <p class="admin-rail-label">وصلة <span>الإدارة</span></p>
        <ng-container [ngTemplateOutlet]="navigation" />
      </aside>
      <div class="admin-main">
        <details class="admin-mobile-nav">
          <summary>أقسام لوحة الإدارة</summary>
          <ng-container [ngTemplateOutlet]="navigation" />
        </details>
        <ng-content />@if(!accounts.demo){<wasla-devices/>}
      </div>
    </div>
    <ng-template #navigation>
      <nav aria-label="أقسام لوحة الإدارة">
        @for (item of links; track item.url) {
          <a [routerLink]="item.url" routerLinkActive="admin-active" [routerLinkActiveOptions]="{exact: item.url === '/admin'}"
             ariaCurrentWhenActive="page">{{ item.title }}</a>
        }
      </nav>
    </ng-template>
  `,
})
export class AdminFrame {
  protected readonly accounts=inject(AccountService);
  private readonly permissions=this.accounts.remote()?.permissions;
  protected readonly links = !this.accounts.demo ? [
    {url:'/admin',title:'نظرة عامة'},
    {url:'/admin/appeals',title:'المخالفات والاعتراضات'},
    {url:'/admin/tickets',title:'الشكاوى والبلاغات'},
    {url:'/admin/identity',title:'مراجعة المستندات'},
    {url:'/admin/accounts',title:'الحسابات والمراجعات'},
    {url:'/admin/orders',title:'الطلبات والحجوزات'},
    {url:'/admin/areas',title:'القرى ونطاق الخدمة'},
    {url:'/admin/finance',title:'المالية'}, {url:'/admin/settlements',title:'التسويات'},
    {url:'/admin/settings',title:'إعدادات التشغيل'},
    {url:'/admin/content',title:'محتوى المساعدة'}, {url:'/admin/audit',title:'سجل الإدارة'}
  ].filter(item=>item.url==='/admin/audit'?Object.values(this.permissions??{}).some(Boolean):item.url==='/admin/identity'?this.permissions?.identity:item.url==='/admin'?true:item.url==='/admin/appeals'?this.permissions?.review&&this.permissions?.operations:item.url==='/admin/tickets'?this.permissions?.review:
    ['/admin/finance','/admin/settlements'].includes(item.url)?this.permissions?.finance:this.permissions?.operations) : [
    { url: '/admin', title: 'نظرة عامة' }, { url: '/admin/orders', title: 'الطلبات والحجوزات' },
    { url: '/admin/users', title: 'العملاء' }, { url: '/admin/drivers', title: 'السائقون' },
    { url: '/admin/areas', title: 'القرى ونطاق الخدمة' }, { url: '/admin/finance', title: 'المالية' },
    { url: '/admin/settlements', title: 'التسويات' }, { url: '/admin/tickets', title: 'الشكاوى والبلاغات' },
    { url: '/admin/appeals', title: 'المخالفات والاعتراضات' }, { url: '/admin/settings', title: 'إعدادات التشغيل' },
    { url: '/admin/content', title: 'المحتوى وشارات الثقة' }, { url: '/admin/audit', title: 'سجل الإدارة' },
  ];
}

