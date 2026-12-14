import { Component, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AccountService, message } from './account.service';
import { display, Stored } from './order-api';
import { Order } from './order.model';

@Component({
  selector: 'wasla-cancel-pending',
  template: ` @if (confirming()) {
      <div class="flow-stack">
        <p>
          تلغي الطلب <bdi>#{{ id() }}</bdi> قبل اختيار السائق؟ هيُغلق أي عرض عليه من غير رسوم.
        </p>
        @if (error()) {
          <p class="feedback warning" role="alert">{{ error() }}</p>
        }
        <div class="action-row">
          <button type="button" class="button danger-button" [disabled]="busy()" (click)="cancel()">
            {{ busy() ? 'جارٍ التحقق…' : error() ? 'أعد محاولة الإلغاء' : 'أكّد الإلغاء' }}
          </button>
          <button type="button" class="button secondary" [disabled]="busy()" (click)="confirming.set(false)">
            رجوع
          </button>
        </div>
      </div>
    } @else {
      <button type="button" class="button secondary" (click)="confirming.set(true)">إلغاء الطلب</button>
    }`,
})
export class CancelPending {
  readonly id = input.required<number>();
  readonly updated = output<Order>();
  private readonly auth = inject(AccountService);
  protected confirming = signal(false);
  protected busy = signal(false);
  protected error = signal('');

  protected async cancel() {
    if (this.busy()) return;
    this.busy.set(true);
    const id = this.id(),
      path = 'orders/' + id;
    try {
      let row: Stored;
      try {
        row = await this.auth.call<Stored>(path + '/cancel-pending', {});
      } catch (e) {
        if (!(e instanceof HttpErrorResponse) || e.status !== 409) throw e;
        row = await this.auth.call<Stored>(path);
      }
      if (this.id() === id) this.updated.emit(display(row));
    } catch (e) {
      this.error.set('تعذّر التأكد من النتيجة. ' + message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
