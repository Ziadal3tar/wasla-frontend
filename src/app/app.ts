import {Pwa} from './pwa';
import {Communication} from './communication';
import { Component, ElementRef, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideBell, LucideClipboardList, LucideDynamicIcon, LucideHouse, LucideUserRound } from '@lucide/angular';
import { RecoveryNotice } from './recovery-notice';
import { AccountService } from './account.service';
import { number } from './demo';
import {Injector,signal} from '@angular/core';
import type {OrdersService} from './orders.service';

@Component({
  selector: 'wasla-root',
  imports: [Pwa, RecoveryNotice, RouterOutlet, RouterLink, RouterLinkActive, LucideDynamicIcon],
  template: `
    <a class="skip-link" href="#main-content" (click)="skipToContent($event)">روح للمحتوى</a>
    @if(auth.portfolio()){
      <aside class="portfolio-strip"><span>نسخة عرض • بيانات اصطناعية فقط · لا تدخل بيانات شخصية أو ترفع ملفات</span>
      @if(auth.signedIn()||auth.admin()){<button class="text-link" (click)="auth.logout()">تبديل الحساب</button>}
      @else {<a class="text-link" routerLink="/login">جرّب المنصة</a>}</aside>
    }
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" routerLink="/" aria-label="وصلة، الرئيسية">
          <img src="wasla.svg" alt="" width="40" height="40">
          <span>وصلة<span class="brand-dot">.</span></span>
        </a>
        <nav aria-label="التنقل الرئيسي">
          @if (auth.admin()) {
            <a routerLink="/admin" routerLinkActive="current">لوحة الإدارة</a>
            @if (auth.demo) { <a routerLink="/demo">بدّل الشخصية</a> }
            <button class="text-link" (click)="auth.logout()">تسجيل الخروج</button>
          } @else {
          <a routerLink="/" routerLinkActive="current" [routerLinkActiveOptions]="{ exact: true }"
             ariaCurrentWhenActive="page" aria-label="الرئيسية">
            <svg [lucideIcon]="house" [size]="18" aria-hidden="true" /><span class="nav-home-label">الرئيسية</span>
          </a>
          <a routerLink="/orders" routerLinkActive="current" ariaCurrentWhenActive="page" aria-label="طلباتي">
            <svg [lucideIcon]="clipboard" [size]="18" aria-hidden="true" /><span class="nav-order-label">طلباتي</span>
          </a>
          @if (auth.signedIn()) {
            <a routerLink="/notifications" routerLinkActive="current" ariaCurrentWhenActive="page" class="nav-bell"
               [attr.aria-label]="unread() ? 'الإشعارات، ' + number.format(unread()) + ' جديدة' : 'الإشعارات'">
              <svg [lucideIcon]="bell" [size]="19" aria-hidden="true" />
              @if (unread()) { <span class="nav-count" aria-hidden="true">{{ number.format(unread()) }}</span> }
            </a>
            <a routerLink="/account" routerLinkActive="current" ariaCurrentWhenActive="page" aria-label="حسابي">
              <svg [lucideIcon]="user" [size]="18" aria-hidden="true" /><span class="nav-account-label">حسابي</span>
            </a>
          } @else {
            <a routerLink="/login" routerLinkActive="current" ariaCurrentWhenActive="page" aria-label="تسجيل الدخول">
              <svg [lucideIcon]="user" [size]="18" aria-hidden="true" /><span>ادخل حسابك</span>
            </a>
          }
          }
        </nav>
      </div>
    </header>
    <main id="main-content" tabindex="-1" [attr.aria-busy]="!!router.currentNavigation()">
      @if (router.currentNavigation()) { <p class="sr-only" role="status">جاري تحميل الصفحة.</p> }
      <wasla-pwa />
      @if(auth.warning()){<p class="feedback container" role="alert">{{auth.warning()}}</p>}
      @if(auth.demo){<p class="container">معاينة محلية · <button class="text-link" (click)="auth.logout()">اخرج من المعاينة</button></p>}
      @if(auth.recoveryCode()){ <wasla-recovery-notice /> }
      <router-outlet (activate)="focusPage()" />
    </main>
    <footer class="site-footer">
      <div class="container footer-inner">
        <a class="brand" routerLink="/" aria-label="وصلة، الرئيسية">
          <img src="wasla.svg" alt="" width="32" height="32">
          <span>وصلة<span class="brand-dot">.</span></span>
        </a>
        <p>@if(auth.dev && !auth.remote()){<a class="text-link" routerLink="/demo">سيناريو المعاينة</a> · }<a class="text-link" routerLink="/help">المساعدة</a></p>
      </div>
    </footer>
  `,
})
export class App {
  protected readonly auth = inject(AccountService);
  protected readonly router = inject(Router);
  private readonly orders=signal<OrdersService|undefined>(undefined);
  constructor(){
    const injector=inject(Injector);
    if(this.auth.demo)void import('./orders.service').then(m=>this.orders.set(injector.get(m.OrdersService)));
  }
  private readonly live=inject(Communication);
  protected readonly unread=()=>this.auth.demo?(this.orders()?.unread()??0):this.live.unread();
  protected readonly house = LucideHouse;
  protected readonly clipboard = LucideClipboardList;
  protected readonly bell = LucideBell;
  protected readonly user = LucideUserRound;
  protected readonly number = number;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private firstPage = true;

  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.host.nativeElement.querySelector<HTMLElement>('main')?.focus();
  }

  protected focusPage(): void {
    if (this.firstPage) {
      this.firstPage = false;
      return;
    }
    requestAnimationFrame(() => {
      if (!location.hash) this.host.nativeElement.querySelector('h1')?.focus({ preventScroll: true });
    });
  }
}

