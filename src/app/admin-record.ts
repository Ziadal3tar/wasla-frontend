import {OrderReview} from './admin-evidence';
import {Discipline} from './discipline';
import {Tickets} from './tickets';
import { LiveFinance } from './live-finance';
import { ExecutionPanel } from './execution-panel';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type {Records} from './order-api';
import {RequestSummary} from './request-summary';
import { AdminFrame } from './admin-frame';
import { settlementState, ticketStatus, verificationLabel } from './admin-index';
import { AdminService } from './admin.service';
import { dateTime, money, number, piasters } from './demo';
import { DRIVER_STATES, DriverStatus } from './driver.model';
import { Order, canCancel, Message, orderStatus, PAYMENT_LABELS, SERVICES } from './order.model';

const TITLES = {
  orders: 'تفاصيل الطلب', users: 'ملف العميل', drivers: 'ملف السائق', finance: 'كشف مديونية السائق',
  settlements: 'مراجعة التسوية', tickets: 'مراجعة الشكوى أو البلاغ', appeals: 'مراجعة الاعتراض',
} as const;
type Page = keyof typeof TITLES;

@Component({
  selector: 'wasla-admin-record',
  imports: [OrderReview,Discipline, Tickets,LiveFinance, ExecutionPanel, RequestSummary,FormsModule, RouterLink, AdminFrame],
  templateUrl: './admin-record.html',
})
export class AdminRecord {
  protected readonly api = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap);
  protected readonly id = computed(() => this.params()?.get('id') ?? '');
  protected readonly mode = this.route.snapshot.data['mode'] as Page;
  protected readonly title = TITLES[this.mode];
  private readonly resolved=toSignal(this.route.data);
  protected readonly records=computed(()=>this.resolved()?.['records'] as Records|null);
  protected readonly refreshed=signal<Order|undefined>(undefined);
  protected readonly order = computed(() => this.refreshed()?.id===Number(this.id())?this.refreshed():(this.records()?.rows??this.api.orders.adminOrders()).find(item => item.id === Number(this.id())));
  protected readonly user = computed(() => this.api.accounts.adminUsers().find(item => item.phone === this.id()));
  protected readonly driver = computed(() => this.api.drivers.adminProfiles().find(item => item.id === this.id()));
  protected readonly settlement = computed(() => this.api.drivers.adminSettlements().find(item => item.id === this.id()));
  protected readonly ticket = computed(() => this.api.support.adminTickets().find(item => item.id === this.id()));
  protected readonly violation = computed(() => this.api.drivers.adminViolations().find(item => item.id === this.id()));
  protected readonly caseSanction = computed(() => this.api.drivers.adminViolations().find(item => item.ticket === this.id()));
  protected readonly sanctionTarget = computed(() => this.api.orders.adminOrders().find(item => item.id === this.ticket()?.order)?.accepted?.driver);
  protected readonly ledger = computed(() => this.api.orders.balanceFor(this.id()));
  protected readonly payments = computed(() => this.api.drivers.adminSettlements().filter(item => item.driver === this.id() && item.status === 'approved'));
  protected readonly corrections = computed(() => this.api.drivers.viewCorrections(this.id()));
  protected readonly orderCorrections = computed(() => this.api.drivers.adminProfiles().flatMap(item => this.api.drivers.viewCorrections(item.id))
    .filter(item => item.order === Number(this.id())));
  protected readonly driverStatus = DRIVER_STATES;
  protected readonly dates = dateTime;
  protected readonly money = piasters;
  protected readonly pounds = money;
  protected readonly number = number;
  protected readonly services = SERVICES;
  protected readonly paymentLabels = PAYMENT_LABELS;
  protected readonly canCancel = canCancel;
  protected readonly orderStatus = orderStatus;
  protected readonly verification = verificationLabel;
  protected readonly settlementState = settlementState;
  protected readonly ticketStatus = ticketStatus;
  protected readonly actor = { customer: 'واجهة العميل / المعاينة', driver: 'السائق', admin: 'مسؤول المنصة' };
  protected readonly feedback = signal<{ text: string; error: boolean } | null>(null);
  protected readonly chat = signal<{ ticket: string; entries: Message[] } | null>(null);
  protected reason = '';
  protected original = '';
  protected correctionAmount = 0;
  protected finding = false;

  protected ordersFor(phone?: string, driver?: string) {
    return this.api.orders.adminOrders().filter(order => order.customer === phone || driver && order.accepted?.driver === driver)
      .sort((a, b) => b.created - a.created);
  }

  protected ticketsFor(phone?: string, order?: number, driver?: string) {
    return this.api.support.adminTickets().filter(item => item.phone === phone || item.order !== undefined &&
      (item.order === order || driver && this.api.orders.adminOrders().some(record => record.id === item.order && record.accepted?.driver === driver)));
  }

  protected result(success: boolean, text: string, failure = 'العملية غير متاحة. راجع حالة السجل واكتب السبب.'): void {
    this.feedback.set({ text: success ? text : failure, error: !success });
    if (success) this.reason = '';
  }

  protected decideSettlement(approved: boolean): void {
    const error = this.api.settlement(this.id(), approved, this.reason);
    this.result(!error, approved ? 'التسوية اتعمدت واتخصمت مرة واحدة.' : 'التسوية اترفضت والمديونية ما اتغيرتش.', error);
  }

  protected decideVerification(status: 'verified' | 'needs-info' | 'rejected'): void {
    this.result(this.api.verify(this.id(), status, this.reason), 'قرار التوثيق اتحفظ ووصل للعميل.');
  }

  protected decideDriver(status: DriverStatus): void {
    this.result(this.api.reviewDriver(this.id(), status, this.reason), 'قرار صلاحية القيادة اتحفظ.', 'راجع السبب والقرية وأي عقوبة إيقاف قائمة.');
  }

  protected decideChange(status: 'approved' | 'needs-info' | 'rejected'): void {
    this.result(this.api.changeDriver(this.id(), status, this.reason), 'قرار تعديل البيانات اتحفظ.');
  }

  protected decideTicket(status: 'reviewing' | 'closed'): void {
    this.result(this.api.reviewTicket(this.id(), status, this.reason, this.finding), 'اتسجّل التحديث واتبلغ صاحب البلاغ.');
  }

  protected viewChat(): void {
    const ticket = this.ticket();
    const entries = ticket && this.api.inspectChat(ticket, this.reason);
    if (entries) this.chat.set({ ticket: ticket.id, entries });
    this.result(!!entries, 'اتسجّل الاطلاع في سجل الإدارة.', 'اكتب سبب الاطلاع أولًا. لازم تكون الشكوى مرتبطة بطلب.');
  }

  protected sanction(kind: 'warning' | 'suspension'): void {
    this.result(this.api.sanction(this.id(), kind, this.reason), 'القرار اتسجّل في ملف المخالفات واتبلغ السائق.');
  }

  protected decideAppeal(accept: boolean): void {
    const item = this.violation();
    this.result(!!item && this.api.appeal(item.driver, item.id, accept, this.reason), 'اتسجّل القرار واتبلغ السائق.');
  }

  protected intervene(action: 'note' | 'cancel'): void {
    this.result(this.api.intervene(Number(this.id()), action, this.reason), 'التدخل اتسجّل في تاريخ الطلب.');
  }

  protected correct(): void {
    const saved = this.api.correct(this.id(), this.original, this.correctionAmount, this.reason);
    this.result(saved, 'قيد التصحيح اتسجّل. الحركة الأصلية محفوظة.', 'اختار حركة، واكتب السبب وقيمة بالقروش لا تؤدي لرصيد دائن.');
    if (saved) { this.original = ''; this.correctionAmount = 0; }
  }
}

