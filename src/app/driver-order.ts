import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { asPiasters, dateTime, money, number, piasters } from './demo';
import { DRIVER_ACTIONS, purchaseLimit, villageKey } from './driver.model';
import { LiveDriver } from './live-driver';
import { DriverNav } from './driver-nav';
import { DriverService } from './driver.service';
import { Adjustment, completed, Order, orderStatus, PAYMENT_LABELS, pendingAdjustment, SERVICES, trackingSteps, upcoming } from './order.model';
import { OrderChat } from './order-chat';
import { OrdersService } from './orders.service';
import { PlatformService } from './platform.service';
import { RequestSummary } from './request-summary';

@Component({
  selector: 'wasla-driver-order',
  imports: [LiveDriver, RouterLink, FormsModule, DriverNav, OrderChat, RequestSummary],
  templateUrl: './driver-order.html',
})
export class DriverOrder {
  protected readonly store = inject(OrdersService);
  protected readonly drivers = inject(DriverService);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap);
  protected readonly id = computed(() => Number(this.params()?.get('id')));
  protected readonly order = computed(() => this.store.driverAssignments().find(item => item.id === this.id()));
  protected readonly publicOrder = computed(() => this.store.driverOpportunities().find(item => item.id === this.id()) ??
    this.store.driverOffers().find(item => item.id === this.id()));
  protected readonly blocked = computed(() => this.publicOrder() ? this.store.offerBlock(this.id()) : '');
  protected readonly services = SERVICES;
  protected readonly status = orderStatus;
  protected readonly payment = PAYMENT_LABELS;
  protected readonly date = dateTime;
  protected readonly money = money;
  protected readonly piasters = piasters;
  protected readonly number = number;
  protected readonly upcoming = upcoming;
  protected readonly completed = completed;
  protected readonly tracking = trackingSteps;
  protected readonly actions = DRIVER_ACTIONS;
  protected readonly pending = pendingAdjustment;
  protected readonly limit = purchaseLimit;
  private readonly platform = inject(PlatformService);
  protected readonly offerMinutes = () => this.platform.policy().offerMinutes;
  protected readonly feedback = signal<{ text: string; error: boolean } | undefined>(undefined);
  protected offerMode: 'proposed' | 'alternative' = 'proposed';
  protected price = 0;
  protected eta = 10;
  protected productIndex = 0;
  protected replacement = '';
  protected extra = 0;
  protected bill = 0;
  protected evidence = false;
  protected readonly away = computed(() => {
    const profile = this.drivers.current();
    const order = this.order();
    return this.platform.policy().temporaryVillageMinutes > 0 && !!profile && !!order && villageKey(profile.village) !== villageKey(order.request.destination.village) &&
      this.store.canUseDestination(order.id);
  });

  private result(error: string, success: string): void {
    this.feedback.set({ error: !!error, text: error || success });
  }

  protected async chat(text:string){
    if(await this.drivers.canOperate()) this.store.sendAsDriver(this.id(),text);
  }

  protected async offer(proposed: number) {
    if (!await this.drivers.canOperate()) return;
    this.result(this.store.submitDriverOffer(this.id(), this.offerMode === 'proposed' ? proposed : this.price, this.eta),
      'عرضك اتبعت للعميل. استنّى اختياره قبل تنفيذ الخدمة.');
  }

  protected async decline() {
    if (!await this.drivers.canOperate()) return;
    this.result(this.store.declineDirect(this.id()) ? '' : 'الطلب المباشر مش متاح.', 'اعتذرت عن الطلب المباشر.');
  }

  protected async begin(simulate: boolean) {
    if (!await this.drivers.canOperate()) return;
    this.result(this.store.beginDriverBooking(this.id(), simulate), 'الحجز بدأ. كمّل من الإجراء الرئيسي.');
  }

  protected async advance(order: Order, stage: number) {
    if (!await this.drivers.canOperate()) return;
    if (this.order()?.stage !== stage) return;
    const error = this.store.advanceDriver(order.id, stage, { amount: asPiasters(this.bill), evidence: this.evidence });
    const next = this.order();
    this.result(error, next && completed(next) ? 'الخدمة اكتملت والعمولة اتسجّلت.' : 'العميل شايف تحديث الطلب دلوقتي.');
  }

  protected async propose(type: Adjustment['type']) {
    if (!await this.drivers.canOperate()) return;
    const error = this.store.proposeDriverChange(this.id(), type, this.productIndex, this.replacement, asPiasters(this.extra));
    this.result(error, 'الطلب اتبعت للعميل. استنّى الموافقة قبل التسجيل.');
    if (!error) { this.replacement = ''; this.extra = 0; }
  }

  protected async destination(order: Order) {
    if (!await this.drivers.canOperate()) return;
    this.result(this.store.useDestination(order.id) ? '' : 'الوضع المؤقت متاح بعد آخر طلب مكتمل فقط.',
      'استقبال الطلبات اتنقل مؤقتًا لقرية التسليم. راجع وقت الانتهاء من لوحة السائق.');
  }
}

