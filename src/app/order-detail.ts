import {SharePanel} from './sharing';
import {CancelPending} from './cancel-pending';
import { ExecutionPanel } from './execution-panel';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CustomerOffers } from './customer-offers';
import type {Records} from './order-api';
import { CustomerService } from './customer.service';
import { dateTime, money, number } from './demo';
import { Adjustment, canCancel, completed, Order, orderStatus, PAYMENT_LABELS, pendingAdjustment, SERVICES, trackingSteps, upcoming, validOffer } from './order.model';
import { OrdersService } from './orders.service';
import { RequestSummary } from './request-summary';
import { PlatformService } from './platform.service';
import { OrderChat } from './order-chat';

@Component({
  selector: 'wasla-order-detail',
  imports: [SharePanel,CancelPending, ExecutionPanel, CustomerOffers, FormsModule, RouterLink, RequestSummary, OrderChat],
  templateUrl: './order-detail.html',
})
export class OrderDetail {
  private readonly route = inject(ActivatedRoute);
  protected readonly store = inject(OrdersService);
  protected readonly customer = inject(CustomerService);
  private readonly params = toSignal(this.route.paramMap);
  private readonly resolved=toSignal(this.route.data);
  protected readonly records=computed(()=>this.resolved()?.['records'] as Records|null);
  protected readonly refreshed = signal<Order|undefined>(undefined);
  protected readonly order = computed(() => this.refreshed()?.id === Number(this.params()?.get('id')) ? this.refreshed() : (this.records()?.rows??this.store.orders()).find(item => item.id === Number(this.params()?.get('id'))));
  protected readonly services = SERVICES;
  protected readonly steps = trackingSteps;
  protected readonly payments = PAYMENT_LABELS;
  protected readonly number = number;
  protected readonly date = dateTime;
  protected readonly currency = money;
  protected readonly status = orderStatus;
  protected readonly validOffer = validOffer;
  protected readonly canCancel = canCancel;
  protected readonly pending = pendingAdjustment;

  protected hasAdjustment(order: Order, type: Adjustment['type']): boolean {
    return order.adjustments?.some(change => change.type === type) ?? false;
  }
  protected readonly completed = completed;
  protected readonly scheduled = upcoming;
  protected readonly duration = () => this.platform.policy().offerMinutes;
  private readonly platform = inject(PlatformService);
  protected readonly selected = signal('');
  protected readonly feedback = signal('');
  protected readonly showCancel = signal(false);
  protected readonly showShare = signal(false);
  protected readonly showInvoice = signal(false);
  protected rating = 5;

  protected hasValid(order: Order): boolean {
    return order.offers.some(offer => validOffer(offer, this.store.now()));
  }

  protected confirmOffer(order: Order): void {
    const issue = this.store.acceptanceIssue(order.id, this.selected());
    this.feedback.set(!issue && this.store.acceptOffer(order.id, this.selected())
      ? 'العرض اتأكد. بيانات السواق والدفع ظهرت تحت.' : issue || 'العرض مش متاح دلوقتي. اختار عرض تاني.');
    this.selected.set('');
  }

  protected cancel(order: Order): void {
    this.feedback.set(this.store.cancel(order.id) ? 'طلبك اتلغى.' : 'الإلغاء المباشر مش متاح في المرحلة دي. تقدر تفتح شكوى.');
    this.showCancel.set(false);
  }

  protected rate(order: Order): void {
    if (this.store.rate(order.id, this.rating)) this.feedback.set('تقييمك اتسجّل.');
  }

  protected shareUrl(order: Order): string { return new URL('/orders/' + order.id, location.origin).href; }

  protected async copy(order: Order): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareUrl(order));
      this.feedback.set('رابط الطلب اتنسخ.');
    } catch { this.feedback.set('تقدر تحدّد الرابط وتنسخه من الحقل.'); }
  }
}

