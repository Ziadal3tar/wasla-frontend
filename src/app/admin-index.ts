import {AdminAudit} from './admin-evidence';
import { Dashboard } from './dashboard';
import {Discipline} from './discipline';
import {Tickets} from './tickets';
import { LiveFinance } from './live-finance';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {Records,listOrders} from './order-api';
import {message} from './account.service';
import { AdminFrame } from './admin-frame';
import { AdminService } from './admin.service';
import { dateTime, number, phoneNumber, piasters } from './demo';
import { DRIVER_STATES, villageKey } from './driver.model';
import { completed, Order, orderStatus, SERVICES, SERVICE_OPTIONS, upcoming } from './order.model';

export const ADMIN_INDEX = {
  home: ['نظرة عامة', 'تابع الطلبات والتوافر والمالية، وابدأ بالسجلات اللي محتاجة قرار.'],
  orders: ['الطلبات والحجوزات', 'ابحث برقم الطلب أو قارن السجلات حسب الخدمة والقرية والموعد.'],
  users: ['العملاء', 'ملفات العملاء وطلبات التوثيق المرتبطة بحساباتهم.'],
  drivers: ['السائقون', 'طلبات الانضمام وتعديلات الأهلية وحالة صلاحية القيادة.'],
  finance: ['مالية المنصة', 'المديونية الحالية لكل سائق وحركات العمولة والتحصيل والتصحيح.'],
  settlements: ['طلبات التسوية', 'الأدلة التجريبية وحالة كل طلب تسوية.'],
  tickets: ['الشكاوى والبلاغات', 'البلاغات العاجلة أولًا، ثم باقي السجلات حسب النشاط.'],
  appeals: ['المخالفات والاعتراضات', 'قرارات التنبيه أو الإيقاف والاعتراضات المرتبطة بها.'],
  audit: ['سجل الإدارة', 'ابحث بالمسؤول أو العملية أو السجل أو السبب.'],
} as const;
type Mode = keyof typeof ADMIN_INDEX;

export const orderFilterLabels = { all: 'كل الحالات', active: 'نشط', completed: 'مكتمل', cancelled: 'ملغي', upcoming: 'حجز قادم' } as const;
export const ticketStatus = (status?: string) => status === 'closed' ? 'تمت المراجعة' : status === 'reviewing' ? 'قيد المراجعة' : 'بانتظار المراجعة';
export const verificationLabel = (status: string) => ({
  verified: 'موثّق', pending: 'قيد المراجعة', unverified: 'غير موثّق', 'needs-info': 'مطلوب استكمال', rejected: 'مرفوض',
})[status] ?? status;
export const settlementState = (status: string) => ({ pending: 'قيد المراجعة', approved: 'مقبولة', rejected: 'مرفوضة' })[status] ?? status;

@Component({
  selector: 'wasla-admin-index',
  imports: [AdminAudit,Dashboard,Discipline, Tickets,LiveFinance, AdminFrame, RouterLink, FormsModule],
  templateUrl: './admin-index.html',
})
export class AdminIndex {
  protected readonly api = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  protected readonly mode = this.route.snapshot.data['mode'] as Mode;
  private readonly records=this.route.snapshot.data['records'] as Records|null;
  private readonly remote=signal(this.records?.rows);
  protected readonly error=signal(this.records?.error??'');
  private readonly rows=computed(()=>this.remote()??this.api.orders.adminOrders());
  private lookup=0;
  protected more=signal(this.records?.rows.length===50);
  protected loading=signal(false);
  protected async older(){
    if(this.loading())return;
    this.loading.set(true); this.error.set('');
    const seq=this.lookup;
    try{
      const rows=await listOrders(this.api.accounts,'',this.rows().at(-1)?.id);
      if(seq===this.lookup){this.remote.set([...this.rows(),...rows]);this.more.set(rows.length===50)}
    }catch(e){this.error.set(message(e))}finally{this.loading.set(false)}
  }
  protected async search(value:string){
    this.q.set(value);
    if(!this.records)return;
    const seq=++this.lookup;
    const number=phoneNumber(value).replace(/[#,٬]/g,'');
    this.error.set('');
    if(!/^\d{1,10}$/.test(number)||Number(number)>2147483647){this.remote.set(this.records.rows);this.more.set(this.records.rows.length===50);return}
    try{
      const result=await listOrders(this.api.accounts,number);
      if(seq===this.lookup){this.remote.set(result);this.more.set(false)}
    }catch(e){if(seq===this.lookup)this.error.set(message(e))}
  }
  protected readonly page = ADMIN_INDEX[this.mode];
  protected readonly q = signal(this.route.snapshot.queryParamMap.get('q') ?? '');
  protected readonly filter = signal(this.route.snapshot.queryParamMap.get('filter') ?? 'all');
  protected readonly village = signal(this.route.snapshot.queryParamMap.get('village') ?? '');
  protected readonly kind = signal(this.route.snapshot.queryParamMap.get('kind') ?? '');
  protected readonly period = signal(this.route.snapshot.queryParamMap.get('period') ?? 'all');
  protected readonly day = signal('');
  protected readonly services = SERVICES;
  protected readonly kinds = SERVICE_OPTIONS;
  protected readonly dates = dateTime;
  protected readonly money = piasters;
  protected readonly number = number;
  protected readonly orderLabels = orderFilterLabels;
  protected readonly status = orderStatus;
  protected readonly driverLabels = DRIVER_STATES;
  protected readonly verification = verificationLabel;
  protected readonly settlementState = settlementState;
  protected readonly ticketStatus = ticketStatus;
  protected readonly villageOptions = computed(() => [...new Set([
    ...this.api.platform.villages().map(item => item.name),
    ...this.rows().flatMap(item => [item.request.pickup.village, item.request.destination.village]),
  ])].sort((a, b) => a.localeCompare(b, 'ar')));

  protected readonly orderBase = computed(() => this.rows().filter(order =>
    this.inPeriod(order.created) && (!this.kind() || order.request.kind === this.kind()) &&
    (!this.village() || (this.records?[order.request.pickup.village]:[order.request.pickup.village, order.request.destination.village]).some(name => villageKey(name) === villageKey(this.village())))));

  protected readonly orders = computed(() => this.orderBase().filter(order => (
    this.filter() === 'all' || (this.records&&this.filter()==='active'? !order.cancelled&&!completed(order):this.orderBucket(order) === this.filter())) &&
    this.matches(String(order.id), order.customer, order.request.pickup.village, order.request.destination.village) &&
    (!this.day() || this.localDay(order.request.timing === 'scheduled' ? Date.parse(order.request.scheduledAt) : order.created) === this.day()))
    .sort((a, b) => b.created - a.created));

  protected readonly users = computed(() => this.api.accounts.adminUsers().filter(item =>
    this.matches(item.name, item.phone) && (this.filter() === 'all' || item.verification === this.filter())));

  protected readonly drivers = computed(() => this.api.drivers.adminProfiles().filter(item => this.matches(item.name, item.phone, item.village) &&
    (this.filter() === 'all' || this.filter() === 'review' && ['waiting','reviewing'].includes(item.status) ||
      this.filter() === 'changes' && item.changeRequest?.status === 'pending' || this.filter() === item.status)));

  protected readonly tickets = computed(() => this.api.support.adminTickets().filter(item =>
    this.matches(item.id, item.subject, item.phone, String(item.order ?? '')) && (this.filter() === 'all' ||
      this.filter() === 'urgent' && item.priority === 'urgent' && item.status !== 'closed' || this.filter() === (item.status ?? 'open')))
    .sort((a, b) => Number(b.priority === 'urgent') - Number(a.priority === 'urgent') || b.time - a.time));

  protected readonly settlements = computed(() => this.api.drivers.adminSettlements().filter(item =>
    this.matches(item.id, this.api.drivers.contact(item.driver).name) && (this.filter() === 'all' || item.status === this.filter()))
    .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.time - a.time));

  protected readonly appeals = computed(() => this.api.drivers.adminViolations().filter(item =>
    this.matches(item.id, item.ticket ?? '', item.title, this.api.drivers.contact(item.driver).name) &&
    (this.filter() === 'all' || (item.appeal?.state ?? 'none') === this.filter())));

  protected readonly audit = computed(() => this.api.platform.audit().filter(entry =>
    this.matches(entry.actor, entry.action, entry.target, entry.reason, entry.change) && this.inPeriod(entry.time)));

  protected readonly totals = computed(() => {
    const orders = this.orderBase();
    const profiles = this.api.drivers.adminProfiles().filter(driver => !this.village() || villageKey(this.api.drivers.village(driver,
      this.api.orders.now())) === villageKey(this.village()));
    const settlements = this.api.drivers.adminSettlements().filter(entry => profiles.some(profile => profile.id === entry.driver));
    return {
      active: orders.filter(item => this.orderBucket(item) === 'active').length,
      completed: orders.filter(item => this.orderBucket(item) === 'completed').length,
      cancelled: orders.filter(item => this.orderBucket(item) === 'cancelled').length,
      upcoming: orders.filter(item => this.orderBucket(item) === 'upcoming').length,
      available: profiles.filter(item => (!this.kind() || item.services.some(kind => kind === this.kind())) &&
        this.api.orders.readyForNewWork(item)).length,
      charged: this.api.orders.adminOrders().filter(order => order.commissionPostedAt !== undefined &&
        this.inPeriod(order.commissionPostedAt) && (!this.kind() || order.request.kind === this.kind()) &&
        (!this.village() || [order.request.pickup.village, order.request.destination.village].some(name => villageKey(name) === villageKey(this.village()))))
        .reduce((total, order) => total + (order.commissionPiasters ?? 0), 0),
      paid: settlements.filter(item => item.status === 'approved' && this.inPeriod(item.reviewedAt ?? item.time)).reduce((sum, item) => sum + item.amount, 0),
      debt: profiles.reduce((sum, item) => sum + this.api.orders.balanceFor(item.id).debt, 0),
      pending: settlements.filter(item => item.status === 'pending' && this.inPeriod(item.time)).reduce((sum, item) => sum + item.amount, 0),
    };
  });

  protected readonly queue = computed(() => [
    { name: 'طلبات انضمام', path: '/admin/drivers', filter: 'review', count: this.api.drivers.adminProfiles().filter(driver => ['waiting','reviewing'].includes(driver.status)).length },
    { name: 'تعديلات بيانات السائقين', path: '/admin/drivers', filter: 'changes', count: this.api.drivers.adminProfiles().filter(driver => driver.changeRequest?.status === 'pending').length },
    { name: 'توثيق العملاء', path: '/admin/users', filter: 'pending', count: this.api.accounts.adminUsers().filter(user => user.verification === 'pending').length },
    { name: 'تسويات معلقة', path: '/admin/settlements', filter: 'pending', count: this.api.drivers.adminSettlements().filter(item => item.status === 'pending').length },
    { name: 'بلاغات عاجلة', path: '/admin/tickets', filter: 'urgent', count: this.api.support.adminTickets().filter(item => item.priority === 'urgent' && item.status !== 'closed').length },
    { name: 'شكاوى وبلاغات جديدة', path: '/admin/tickets', filter: 'open', count: this.api.support.adminTickets().filter(item => !item.status || item.status === 'open').length },
    { name: 'اعتراضات معلقة', path: '/admin/appeals', filter: 'pending', count: this.api.drivers.adminViolations().filter(item => item.appeal?.state === 'pending').length },
  ]);

  private matches(...values: string[]): boolean {
    const normalize = (value: string) => phoneNumber(value).replace(/[٬,]/g, '').toLocaleLowerCase('ar');
    const query = normalize(this.q()).replace(/^#/,'');
    return !query || values.some(value => normalize(value).includes(query));
  }

  private localDay(epoch: number): string {
    return new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo'}).format(epoch);
  }

  protected inPeriod(time: number): boolean {
    return this.period() === 'all' || (this.period() === 'today' ? this.localDay(time) === this.localDay(this.api.orders.now()) :
      this.localDay(time)>=this.weekStart() && this.localDay(time)<=this.localDay(this.api.orders.now()));
  }

  private weekStart(){
    const today=Date.parse(this.localDay(this.api.orders.now())+'T00:00:00Z');
    return new Date(today-6*86400000).toISOString().slice(0,10);
  }
  protected orderBucket(order: Order): 'active' | 'completed' | 'cancelled' | 'upcoming' {
    return order.cancelled ? 'cancelled' : completed(order) ? 'completed' : (!this.records||!!order.confirmation)&&upcoming(order, this.api.orders.now()) ? 'upcoming' : 'active';
  }
}

