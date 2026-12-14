import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountService, message } from './account.service';
import { PlatformService, type HelpText } from './platform.service';

@Component({
  selector: 'wasla-help',
  imports: [RouterLink],
  template: `
    <div class="container flow-page">
      <header class="flow-heading">
        <h1 tabindex="-1">المساعدة والسياسات</h1>
        <p>تابع طلبك وتواصل مع وصلة.</p>
      </header>
      @if (error()) {
        <p role="alert">{{ error() }}</p>
        <button class="button secondary" (click)="load()">إعادة المحاولة</button>
      } @else if (content(); as item) {
        <div class="flow-layout">
          <div class="flow-stack">
            <section class="panel flow-stack">
              <h2>الأسئلة الشائعة</h2>
              <p class="admin-copy">{{ item.faq }}</p>
            </section>
            <section class="panel flow-stack">
              <h2>السياسات</h2>
              <p class="admin-copy">{{ item.policies }}</p>
            </section>
          </div>
          <aside class="panel flow-stack">
            <h2>التواصل والدعم</h2>
            <p>{{ item.contact }}</p>
            <p>{{ item.supportHours }}</p>
            @if (auth.admin()) {
              <a routerLink="/admin" class="button secondary">لوحة الإدارة</a>
            } @else {
              <div>
                <a
                  class="button primary"
                  [routerLink]="auth.signedIn() ? '/support' : '/login'"
                  [queryParams]="auth.signedIn() ? {} : { next: '/support' }"
                  >افتح الدعم</a
                >
              </div>
            }
          </aside>
        </div>
      } @else {
        <p role="status">جارٍ تحميل المساعدة…</p>
      }
    </div>
  `,
})
export class Help {
  protected readonly auth = inject(AccountService);
  private platform = inject(PlatformService);
  protected content = signal<HelpText | null>(null);
  protected error = signal('');
  constructor() {
    void this.load();
  }
  protected async load() {
    this.error.set('');
    try {
      this.content.set((await this.platform.readHelp()).content);
    } catch (e) {
      this.error.set(message(e));
    }
  }
}
