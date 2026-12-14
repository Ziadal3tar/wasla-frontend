import { AccountService } from './account.service';
import { PushSettings } from './device-push';
import { Component, inject, HostListener } from '@angular/core';
import { Router } from '@angular/router';
import { dateTime } from './demo';
import { Communication, descriptions, type Notice } from './communication';
@Component({
  selector: 'wasla-inbox',
  imports: [PushSettings],
  template: ` <section class="panel flow-stack narrow-flow" aria-label="إشعارات الطلبات">
    @if(!auth.portfolio()){<wasla-device-push />}@else{<p>إشعارات العرض داخل المنصة فقط.</p>}
    <div class="compact-row">
      <h2>غير مقروء · {{ live.unread() }}</h2>
      <button class="button secondary" [disabled]="live.loading()" (click)="live.refresh()">
        تحديث الإشعارات
      </button>
    </div>
    @if (!live.connected()) {
      <p class="muted">التحديث اللحظي متوقف. هنعرض الإشعارات المحفوظة عند رجوع الاتصال.</p>
    }
    @if (live.error()) {
      <p role="alert">{{ live.error() }}</p>
    }
    @for (n of live.page(); track n.id) {
      <article class="compact-record" [attr.data-event]="n.event">
        <div>
          <h2 class="small-heading">
            {{ labels[n.event] }} · <bdi>#{{ n.violationId ?? n.orderId }}</bdi>
          </h2>
          @if (n.scheduledAt) {
            <p>موعد الخدمة {{ date(n.scheduledAt) }} بتوقيت مصر</p>
          }
          <p>{{ date(n.createdAt) }} · {{ n.read ? 'مقروء' : 'غير مقروء' }}</p>
        </div>
        <div class="action-row">
          @if (!n.read) {
            <button type="button" class="text-link" (click)="live.mark(n)">علّم كمقروء</button>
          }
          <button class="button secondary" (click)="open(n)">
            {{
              n.violationId
                ? 'السبب والمدة وحق الاعتراض'
                : n.ticketId
                  ? 'تفاصيل الشكوى #' + n.ticketId
                  : 'تفاصيل الطلب'
            }}
          </button>
        </div>
      </article>
    } @empty {
      @if (!live.loading() && !live.error()) {
        <p>مفيش إشعارات لسه.</p>
      }
    }
    @if (live.more()) {
      <button class="button secondary" [disabled]="live.loading()" (click)="live.refresh(true)">
        إشعارات أقدم
      </button>
    }
  </section>`,
})
export class Inbox {
  protected auth=inject(AccountService);
  protected live = inject(Communication);
  private router = inject(Router);
  protected date = dateTime;
  protected labels = descriptions;
  @HostListener('window:focus') ngOnInit() {
    void this.live.refresh();
  }
  protected async open(n: Notice) {
    if (n.violationId) {
      if (n.read || (await this.live.mark(n)))
        await this.router.navigate([n.audience === 'driver' ? '/drive/violations' : '/violations'], {
          queryParams: { decision: n.violationId },
        });
      return;
    }
    if (n.ticketId) {
      if (n.read || (await this.live.mark(n)))
        await this.router.navigate([n.audience === 'driver' ? '/drive/support' : '/support'], {
          queryParams: { ticket: n.ticketId },
        });
      return;
    }
    if (n.read || (await this.live.mark(n)))
      await this.router.navigate([n.audience === 'driver' ? '/drive/orders' : '/orders', n.orderId]);
  }
}
