import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AccountService } from './account.service';
import { asPiasters, DEMO, DRIVERS, money, persist } from './demo';
import { DriverOpportunity, DriverProfile, liveAssignment, overlaps, purchaseLimit, villageKey, workWindow } from './driver.model';
import { DriverService } from './driver.service';
import {
  Adjustment, canCancel, completed, DriverId, emptyRequest, Offer, Order,
  pendingAdjustment, RequestData, ServiceKind, STEPS, upcoming, validOffer,
} from './order.model';

import { PlatformService } from './platform.service';

export type Notice = { id: string; order?: number; link?: string; text: string; time: number; read: boolean };
type History = { orders: Order[]; notices: Notice[]; driverNotices?: Notice[] };
const EMPTY: History = { orders: [], notices: [] };
const EXAMPLE_PHONE = '01000000000';

function sampleOffers(request: RequestData, now: number, minutes: number = DEMO.offerMinutes): Offer[] {
  const preferred = DRIVERS.find(driver => driver.id === request.favorite) ?? DRIVERS[0];
  const alternate = DRIVERS.find(driver => driver.id !== preferred.id) ?? DRIVERS[1];
  const base = request.proposedPrice || 70;
  return [
    { id: crypto.randomUUID(), driver: preferred.id, price: base, eta: 8, expires: now + minutes * 60_000 },
    { id: crypto.randomUUID(), driver: alternate.id, price: base + 15, eta: 12, expires: now + minutes * 60_000 },
  ];
}

function seed(): History {
  const now = Date.now();
  const examples: { kind: ServiceKind; id: number; stage: number; pickup: string; destination: string }[] = [
    { kind: 'ride', id: 1043, stage: -1, pickup: 'المعادي', destination: 'وسط البلد' },
    { kind: 'parcel', id: 1042, stage: 3, pickup: 'مدينة نصر', destination: 'مصر الجديدة' },
    { kind: 'shopping', id: 1041, stage: 4, pickup: 'الدقي', destination: 'التجمع الخامس' },
    { kind: 'ride', id: 1040, stage: 0, pickup: 'الدقي', destination: 'الزمالك' },
    { kind: 'parcel', id: 1039, stage: -1, pickup: 'شبرا', destination: 'العباسية' },
    { kind: 'shopping', id: 1038, stage: 2, pickup: 'المعادي', destination: 'حلوان' },
  ];
  const orders = examples.map(({ kind, id, stage, pickup, destination }): Order => {
    const request: RequestData = {
      ...emptyRequest(kind),
      pickup: { village: pickup, landmark: 'قدام الصيدلية' },
      destination: { village: destination, landmark: 'جنب المخبز' },
      proposedPrice: 95,
    };
    if (kind === 'parcel') Object.assign(request, { parcelDescription: 'علبة كتب', recipientName: 'نور', recipientPhone: '01000000021' });
    if (kind === 'shopping') Object.assign(request, {
      products: [{ name: 'قهوة', quantity: 2 }, { name: 'لبن', quantity: 1 }], budget: 250, shop: 'السوبر ماركت',
    });
    if (id === 1040) Object.assign(request, { timing: 'scheduled', scheduledAt: new Date(now + 2 * 86_400_000).toISOString() });
    const offers = sampleOffers(request, now);
    if (id === 1039) offers.forEach(offer => { offer.expires = now - 60_000; });
    return {
      id, customer: EXAMPLE_PHONE, request, created: now - 30 * 60_000, stage, offers,
      accepted: stage >= 0 ? offers[0] : undefined,
      actualPurchases: kind === 'shopping' && stage >= 2 ? 215 : undefined,
      messages: stage >= 0 ? [{ from: 'driver', text: 'أهلاً! هنقدر نتابع الطلب هنا.', time: now }] : [],
    };
  });
  return { orders, notices: [
    { id: 'offer-1043', order: 1043, text: 'وصلت عروض على طلب المشوار.', time: now, read: false },
    { id: 'parcel-1042', order: 1042, text: 'طردك في الطريق للتسليم.', time: now, read: false },
  ] };
}

@Injectable({ providedIn: 'root' })
export class OrdersService {
  private readonly auth = inject(AccountService);
  private readonly drivers = inject(DriverService);
  private readonly platform = inject(PlatformService);
  private readonly records = persist<Record<string, History>>('order-history-v2', {});
  private readonly clock = signal(Date.now());
  readonly now = this.clock.asReadonly();
  private readonly history = computed(() => this.records.value()[this.auth.current()?.phone ?? ''] ?? EMPTY);
  readonly orders = computed(() => this.history().orders);
  readonly notices = computed(() => this.history().notices);
  readonly unread = computed(() => this.notices().filter(notice => !notice.read).length);
  readonly driverNotices = computed(() => this.history().driverNotices ?? []);
  private readonly allOrders = computed(() => Object.values(this.records.value()).flatMap(entry => entry.orders));
  readonly adminOrders = computed(() => this.auth.admin() ? this.allOrders() : []);
  readonly driverAssignments = computed(() => {
    const profile = this.driverProfile();
    return profile ? this.allOrders().filter(order => order.accepted?.source === 'driver' &&
      order.accepted.driver === profile.id && order.customer !== profile.phone) : [];
  });
  readonly driverMoney = computed(() => {
    const profile = this.drivers.current();
    const entries = profile ? this.commissions(profile.id) : [];
    const charged = entries.reduce((sum, order) => sum + order.commissionPiasters!, 0);
    const paid = profile ? this.drivers.paid(profile.id) : 0;
    const corrections = profile ? this.drivers.correctionTotal(profile.id) : 0;
    return { entries, charged, paid, corrections, debt: Math.max(0, charged + corrections - paid) };
  });

  constructor() {
    const saved = this.records.value();
    const records = saved[EXAMPLE_PHONE] ? saved : { ...saved, [EXAMPLE_PHONE]: seed() };
    const migration = Object.values(records).some(history => history.orders.some(order => order.commissionPiasters === undefined));
    if (migration) {
      this.records.set(Object.fromEntries(Object.entries(records).map(([phone, history]) => [phone, {
        ...history, orders: history.orders.map(order => order.commissionPiasters === undefined
          ? { ...order, commissionPiasters: DEMO.commissionPiasters[order.request.kind] } : order),
      }])));
    }
    const timer = setInterval(() => this.clock.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private save(history: History): void {
    const phone = this.auth.current()?.phone;
    if (phone) this.records.set({ ...this.records.value(), [phone]: history });
  }

  private notice(order: number | undefined, text: string, link?: string): Notice {
    return { id: crypto.randomUUID(), order, text, time: Date.now(), read: false, link };
  }

  private recordEvent(current: Order, next: Order, actor: 'customer' | 'driver' | 'admin', text?: string): Order {
    return text ? { ...next, events: [...(current.events ?? []), { time: Date.now(), actor, text }] } : next;
  }

  private update(id: number, change: (order: Order) => Order, notice?: string): boolean {
    const history = this.history();
    const current = history.orders.find(order => order.id === id);
    if (!current) return false;
    const next = change(current);
    if (next === current) return false;
    const notices = notice ? [this.notice(id, notice), ...history.notices] : history.notices;
    const records = { ...this.records.value(), [current.customer]: {
      ...history, orders: history.orders.map(order => order === current ? this.recordEvent(current, next, 'customer', notice) : order), notices,
    } };
    if (!current.accepted && next.accepted?.source === 'driver') {
      this.addDriverNotice(records, next.accepted.driver, id, 'العميل اختار عرضك. بيانات الطلب ظهرت في التفاصيل.');
      for (const offer of current.offers.filter(item => item.source === 'driver' && item.driver !== next.accepted!.driver)) {
        this.addDriverNotice(records, offer.driver, id, 'العميل اختار عرضًا آخر وأغلق الطلب.');
      }
    }
    if (current.accepted?.source === 'driver' && notice) {
      this.addDriverNotice(records, current.accepted.driver, id, notice);
    }
    this.records.set(records);
    return true;
  }

  create(request: RequestData): number | null {
    const customer = this.auth.current();
    const policy = this.platform.policy();
    if (!customer || this.platform.requestIssue(request) || (request.kind === 'shopping' && request.budget > policy.purchaseVerificationLimit &&
        customer.verification !== 'verified')) return null;
    if (request.timing === 'scheduled' && !(new Date(request.scheduledAt).getTime() > Date.now())) return null;
    const history = this.history();
    const id = Math.max(1043, ...Object.values(this.records.value()).flatMap(entry => entry.orders.map(order => order.id))) + 1;
    const now = Date.now();
    const target = request.directToFavorite ? this.drivers.get(request.favorite) : undefined;
    if (request.directToFavorite && (!target || target.status !== 'approved' || target.phone === customer.phone)) return null;
    const order: Order = {
      id, request, customer: customer.phone, created: now, stage: -1, offers: [], messages: [],
      commissionPiasters: this.platform.commission(request.kind, now), serviceMinutes: policy.serviceMinutes[request.kind],
      transferMinutes: policy.transferMinutes, latenessMinutes: policy.latenessMinutes,
      direct: target ? { driver: target.id, expires: now + policy.directMinutes * 60_000 } : undefined,
    };
    const records = { ...this.records.value(), [customer.phone]: {
      ...history, orders: [order, ...history.orders], notices: [this.notice(id, 'طلبك اتسجّل بنجاح.'), ...history.notices],
    } };
    if (target) this.addDriverNotice(records, target.id, id, 'وصلك طلب مباشر من عميل.');
    this.records.set(records);
    return id;
  }

  generateOffers(id: number): void {
    const now = Date.now();
    this.update(id, order => !order.cancelled && !order.accepted && !order.direct && !order.offers.some(offer => validOffer(offer, now))
      ? { ...order, offers: [...order.offers.filter(offer => offer.source === 'driver'), ...sampleOffers(order.request, now, this.platform.policy().offerMinutes)] } : order, 'وصلت عروض تجريبية جديدة.');
    this.clock.set(now);
  }

  expireOffers(id: number): void {
    const now = Date.now();
    this.update(id, order => !order.cancelled && !order.accepted
      ? { ...order, offers: order.offers.map(offer => ({ ...offer, expires: Math.min(offer.expires, now) })) } : order,
    'العروض السابقة انتهت.');
    this.clock.set(now);
  }

  acceptanceIssue(id: number, offerId: string): string {
    const order = this.orders().find(item => item.id === id);
    const offer = order?.offers.find(item => item.id === offerId);
    if (!order || order.cancelled || order.accepted || !offer || !validOffer(offer)) {
      return 'العرض مش متاح دلوقتي. راجع الصلاحية واختار عرض صالح.';
    }
    const driver = offer.source === 'driver' ? this.drivers.get(offer.driver) : undefined;
    return offer.source === 'driver' && (!driver || this.blockReason(order, driver, Date.now()))
      ? 'السواق مش قادر يؤكّد الموعد أو يستقبل التزام جديد. اختار عرض تاني أو تابع العروض.' : '';
  }

  acceptOffer(id: number, offerId: string): boolean {
    return this.update(id, order => {
      const offer = order.offers.find(candidate => candidate.id === offerId);
      if (order.cancelled || order.accepted || !offer || !validOffer(offer)) return order;
      const driver = offer.source === 'driver' ? this.drivers.get(offer.driver) : undefined;
      if (offer.source === 'driver' && (!driver || this.blockReason(order, driver, Date.now()))) return order;
      return {
        ...order, accepted: offer, stage: 0,
        startedAt: driver && order.request.timing === 'now' ? Date.now() : undefined,
        messages: driver ? order.messages :
          [{ from: 'driver', text: 'أهلاً! استلمت تأكيد الطلب. لو في تفاصيل زيادة ابعتها هنا.', time: Date.now() }],
      };
    }, 'تم تأكيد عرض السواق.');
  }

  startScheduled(id: number): void {
    this.update(id, order => order.accepted && order.accepted.source !== 'driver' && !order.cancelled && !completed(order) && upcoming(order)
      ? { ...order, scheduleStarted: true } : order, 'بدأ تنفيذ الحجز في سيناريو المعاينة.');
  }

  advance(id: number): boolean {
    return this.update(id, order => {
      if (!order.accepted || order.accepted.source === 'driver' || order.cancelled || completed(order) || upcoming(order) ||
          pendingAdjustment(order)) return order;
      const stage = order.stage + 1;
      const purchased = order.request.kind === 'shopping' && stage === 2;
      if (!purchased) return { ...order, stage };
      const changes = order.adjustments ?? [];
      const replacement = changes.find(change => change.type === 'replacement');
      const products = order.request.products.flatMap((product, index) => {
        if (index !== 0 || !replacement) return [product];
        return replacement.decision === 'accepted' ? [{ ...product, name: product.name + ' (البديل المتفق عليه)' }] : [];
      });
      const extra = changes.filter(change => change.decision === 'accepted').reduce((total, change) => total + change.extra, 0);
      const baseline = Math.round(order.request.budget * 0.8 * products.length / order.request.products.length);
      return { ...order, stage, actualPurchases: products.length ? baseline + extra : 0, purchasedProducts: products };
    }, 'حالة طلبك اتحدّثت.');
  }

  cancel(id: number): boolean {
    return this.update(id, order => canCancel(order) ? { ...order, cancelled: true } : order, 'تم إلغاء طلبك.');
  }

  simulateAdjustment(id: number, type: Adjustment['type']): boolean {
    return this.update(id, order => {
      if (!order.accepted || order.accepted.source === 'driver' || order.stage !== 1 || order.request.kind !== 'shopping' || order.cancelled || upcoming(order) ||
          pendingAdjustment(order) || order.adjustments?.some(change => change.type === type) ||
          (type === 'replacement' && order.request.alternatives === 'skip')) return order;
      const extra = type === 'increase' ? DEMO.demoIncrease : 0;
      const adjustment: Adjustment = { type, extra, decision: 'pending', text: type === 'increase'
        ? 'السواق طلب زيادة ' + money(extra) + ' على تكلفة المشتريات.'
        : order.request.products[0].name + ' مش متاح. السواق بيقترح نفس الكمية من علامة تانية.' };
      return { ...order, adjustments: [...(order.adjustments ?? []), adjustment] };
    }, 'السواق طلب موافقتك على تعديل المشتريات.');
  }

  decideAdjustment(id: number, approved: boolean, adjustmentId?: string): void {
    this.update(id, order => {
      const pending = pendingAdjustment(order);
      if (order.cancelled || !pending || pending.id !== adjustmentId) return order;
      return { ...order, adjustments: order.adjustments?.map(change => change === pending
        ? { ...change, decision: approved ? 'accepted' : 'rejected' } : change) };
    }, approved ? 'تمت الموافقة على تعديل المشتريات.' : 'تم رفض تعديل المشتريات.');
  }

  send(id: number, text: string): boolean {
    if (!text.trim()) return false;
    const time = Date.now();
    return this.update(id, order => order.accepted && !order.cancelled && !completed(order)
      ? { ...order, messages: [...order.messages, { from: 'customer', text: text.trim(), time },
        ...(order.accepted.source === 'driver' ? [] : [{ from: 'driver' as const, text: 'وصلت رسالتك. شكرًا على التوضيح.', time: time + 1 }])] } : order,
    'وصلك تحديث في محادثة الطلب.');
  }

  rate(id: number, rating: number): boolean {
    return this.update(id, order => completed(order) && !order.rating && Number.isInteger(rating) && rating >= 1 && rating <= 5
      ? { ...order, rating } : order);
  }

  markRead(id?: string): void {
    const history = this.history();
    this.save({ ...history, notices: history.notices.map(notice => !id || id === notice.id
      ? { ...notice, read: true } : notice) });
  }

  driver(id: DriverId) { return this.drivers.contact(id); }

  private addDriverNotice(records: Record<string, History>, id: string, order: number, text: string): void {
    const profile = this.drivers.get(id);
    if (!profile) return;
    const history = records[profile.phone] ?? EMPTY;
    records[profile.phone] = { ...history, driverNotices: [this.notice(order, text), ...(history.driverNotices ?? [])] };
  }

  markDriverRead(id?: string): void {
    const history = this.history();
    this.save({ ...history, driverNotices: (history.driverNotices ?? []).map(notice => !id || notice.id === id
      ? { ...notice, read: true } : notice) });
  }

  private driverProfile(): DriverProfile | undefined {
    const profile = this.drivers.current();
    return profile?.status === 'approved' ? profile : undefined;
  }

  private commissions(driver: string): Order[] {
    return this.allOrders().filter(order => order.accepted?.source === 'driver' && order.accepted.driver === driver &&
      completed(order) && order.commissionPostedAt !== undefined && order.commissionPiasters !== undefined);
  }

  private debt(driver: string): number {
    const charged = this.commissions(driver).reduce((total, order) => total + order.commissionPiasters!, 0);
    return Math.max(0, charged + this.drivers.correctionTotal(driver) - this.drivers.paid(driver));
  }

  private commitments(driver: string, ignoreId: number): Order[] {
    return this.allOrders().filter(order => order.id !== ignoreId && liveAssignment(order, driver));
  }

  isCurrent(order: Order): boolean {
    return order.request.timing === 'now' || !!order.startedAt || !!order.scheduleStarted;
  }

  private blockReason(order: Order, profile: DriverProfile, now: number): string {
    if (profile.status !== 'approved' || order.customer === profile.phone) return 'الطلب غير متاح لهذا الحساب.';
    if (!profile.available) return 'فعّل التوفر لاستقبال طلبات جديدة.';
    if (this.debt(profile.id) >= this.platform.policy().debtLimit) return 'وصلت لحد المديونية. تقدر تكمّل التزاماتك المؤكدة.';
    const routeIssue = this.platform.requestIssue(order.request);
    if (routeIssue) return routeIssue;
    if (order.direct && !order.direct.released && (order.direct.driver !== profile.id || order.direct.declined ||
        order.direct.expires <= now)) return 'الطلب المباشر غير متاح.';
    if (villageKey(order.request.pickup.village) !== villageKey(this.drivers.village(profile, now)) ||
        !profile.services.includes(order.request.kind) || !profile.payments.includes(order.request.payment)) {
      return 'قرية البداية أو الخدمة أو طريقة الدفع خارج تفضيلاتك الحالية.';
    }
    if (order.request.timing === 'scheduled' && Date.parse(order.request.scheduledAt) <= now) return 'موعد الحجز فات.';
    const commitments = this.commitments(profile.id, order.id);
    if (order.request.timing === 'now' && commitments.some(item => this.isCurrent(item))) return 'عندك طلب جاري بالفعل.';
    if (commitments.some(item => overlaps(workWindow(order, now), workWindow(item, now)))) {
      return 'الوقت بيتعارض مع حجز مؤكد، مع احتساب هامش الانتقال.';
    }
    return '';
  }

  private isDirectInvitation(order: Order, profile: DriverProfile, now: number): boolean {
    return order.customer !== profile.phone && !order.cancelled && !order.accepted && order.direct?.driver === profile.id &&
      !order.direct.released && !order.direct.declined && order.direct.expires > now;
  }

  private projection(order: Order, profile: DriverProfile, now: number, ownOffer = [...order.offers].reverse()
    .find(offer => offer.source === 'driver' && offer.driver === profile.id)): DriverOpportunity {
    const data = order.request;
    const schedule = data.scheduledAt;
    const clean = (text: string) => text.replace(/(?:\+?\d|[٠-٩۰-۹])(?:[\s+().-]*(?:\d|[٠-٩۰-۹])){6,}/g, '[رقم مخفي]');
    const work = data.kind === 'ride' ? 'عدد الركاب ' + data.passengers + ' · ' + (clean(data.luggage) || 'بدون أمتعة') :
      data.kind === 'parcel' ? clean(data.parcelDescription) : data.products.map(item => clean(item.name) + ' × ' + item.quantity).join('، ') +
        ' · ميزانية ' + money(data.budget);
    return {
      id: order.id, kind: data.kind, pickup: clean(data.pickup.village), destination: clean(data.destination.village), timing: data.timing,
      scheduledAt: schedule, payment: data.payment, price: data.proposedPrice, work,
      direct: this.isDirectInvitation(order, profile, now), directUntil: order.direct?.expires,
      ownOffer, outcome: !ownOffer ? undefined : order.accepted?.id === ownOffer.id ? 'selected' :
        order.accepted || order.cancelled || order.direct?.declined && !order.direct.released ? 'closed' :
        !validOffer(ownOffer, now) ? 'expired' : 'waiting',
    };
  }

  readonly driverOpportunities = computed(() => {
    const profile = this.driverProfile();
    const now = this.now();
    return profile ? this.allOrders().filter(order => !order.cancelled && !order.accepted &&
      (this.isDirectInvitation(order, profile, now) || !this.blockReason(order, profile, now)))
      .map(order => this.projection(order, profile, now)) : [];
  });

  readonly driverOffers = computed(() => {
    const profile = this.driverProfile();
    const now = this.now();
    return profile ? this.allOrders().flatMap(order => [...order.offers].reverse()
      .filter(offer => offer.source === 'driver' && offer.driver === profile.id)
      .map(offer => this.projection(order, profile, now, offer))) : [];
  });

  offerBlock(id: number): string {
    const profile = this.driverProfile();
    const order = this.allOrders().find(item => item.id === id);
    if (!profile || !order || order.cancelled || order.accepted) return 'الطلب مش متاح دلوقتي.';
    return this.blockReason(order, profile, this.now());
  }

  private serviceUpdate(order: Order, next: Order, customerNotice: string): void {
    const original = this.records.value()[order.customer];
    this.records.set({ ...this.records.value(), [order.customer]: {
      ...original, orders: original.orders.map(item => item.id === order.id ? this.recordEvent(order, next, 'driver', customerNotice) : item),
      notices: [this.notice(order.id, customerNotice), ...original.notices],
    } });
  }

  submitDriverOffer(id: number, price: number, eta: number): string {
    const profile = this.driverProfile();
    const order = this.allOrders().find(item => item.id === id);
    const now = Date.now();
    if (!profile || !order || order.cancelled || order.accepted) return 'الطلب مش متاح دلوقتي.';
    const blocked = this.blockReason(order, profile, now);
    if (blocked) return blocked;
    if (order.offers.some(offer => offer.source === 'driver' && offer.driver === profile.id && validOffer(offer, now))) {
      return 'عندك عرض صالح على الطلب ده بالفعل.';
    }
    if (!Number.isSafeInteger(asPiasters(price)) || price < 1 || price > 100_000 ||
        !Number.isInteger(eta) || eta < 1 || eta > 180) return 'راجع السعر ووقت الوصول من دقيقة إلى ١٨٠ دقيقة.';
    const expires = Math.min(now + this.platform.policy().offerMinutes * 60_000, order.direct && !order.direct.released ? order.direct.expires : Infinity);
    const offer: Offer = { id: crypto.randomUUID(), submittedAt: now, driver: profile.id, price: asPiasters(price) / 100, eta, expires, source: 'driver' };
    this.serviceUpdate(order, { ...order, offers: [...order.offers, offer] }, 'وصل عرض من ' + profile.name + '.');
    this.clock.set(now);
    return '';
  }

  declineDirect(id: number): boolean {
    const profile = this.driverProfile();
    const order = this.allOrders().find(item => item.id === id);
    if (!profile || !order?.direct || !this.isDirectInvitation(order, profile, Date.now())) return false;
    this.serviceUpdate(order, { ...order, direct: { ...order.direct, declined: true },
      offers: order.offers.map(offer => offer.driver === profile.id ? { ...offer, expires: Math.min(offer.expires, Date.now()) } : offer) },
    'السواق المفضل اعتذر. تقدر تنشر الطلب لباقي السواقين.');
    return true;
  }

  canRelease(order: Order, now = Date.now()): boolean {
    return !!order.direct && !order.direct.released && !order.accepted && !order.cancelled &&
      (!!order.direct.declined || order.direct.expires <= now);
  }

  releaseDirect(id: number): void {
    this.update(id, order => order.direct && this.canRelease(order)
      ? { ...order, direct: { ...order.direct, released: true } } : order, 'الطلب اتنشر للسواقين المؤهلين.');
  }

  expireDirect(id: number): void {
    const now = Date.now();
    this.update(id, order => order.direct && !order.direct.released && !order.accepted && !order.cancelled
      ? { ...order, direct: { ...order.direct, expires: now },
        offers: order.offers.map(offer => ({ ...offer, expires: Math.min(offer.expires, now) })) } : order);
    this.clock.set(now);
  }

  private assigned(id: number): Order | undefined { return this.driverAssignments().find(order => order.id === id); }

  beginDriverBooking(id: number, simulate = false): string {
    const order = this.assigned(id);
    if (!order?.accepted || !liveAssignment(order, order.accepted.driver) || this.isCurrent(order)) return 'الحجز بدأ أو مش متاح.';
    const now = Date.now();
    if (!simulate && upcoming(order, now)) return 'ميعاد الحجز لسه ما جاش.';
    const grace = (order.latenessMinutes ?? this.platform.policy().latenessMinutes) * 60_000;
    if (!simulate && now > Date.parse(order.request.scheduledAt) + grace) return 'فترة السماح انتهت. بلّغ الدعم من تفاصيل الحجز.';
    const others = this.commitments(order.accepted.driver, id);
    const next = { ...order, startedAt: now, scheduleStarted: true };
    if (others.some(other => this.isCurrent(other) || overlaps(workWindow(next, now), workWindow(other, now)))) {
      return 'البدء الآن بيتعارض مع طلب جاري أو حجز مؤكد.';
    }
    this.serviceUpdate(order, next, 'السواق بدأ تنفيذ الحجز.');
    return '';
  }

  advanceDriver(id: number, expectedStage: number, receipt?: { amount: number; evidence: boolean }): string {
    const order = this.assigned(id);
    if (!order?.accepted || !liveAssignment(order, order.accepted.driver) || !this.isCurrent(order) || order.stage !== expectedStage) {
      return 'الحالة اتغيرت بالفعل أو الطلب غير متاح.';
    }
    if (this.commitments(order.accepted.driver, id).some(other => this.isCurrent(other))) return 'عندك طلب جاري تاني.';
    if (pendingAdjustment(order)) return 'استنّى قرار العميل على التعديل قبل متابعة التنفيذ.';
    const next: Order = { ...order, stage: order.stage + 1 };
    if (order.request.kind === 'shopping' && next.stage === 2) {
      if (!receipt?.evidence || !Number.isSafeInteger(receipt.amount) || receipt.amount < 0 || receipt.amount > purchaseLimit(order)) {
        return 'أرفق الفاتورة التجريبية واكتب مبلغًا في حدود الميزانية أو موافقة العميل.';
      }
      const changes = order.adjustments ?? [];
      next.purchasedProducts = order.request.products.flatMap((product, index) => {
        const change = changes.find(item => item.type === 'replacement' && item.productIndex === index);
        return !change ? [product] : change.decision === 'accepted' ? [{ ...product, name: change.replacement ?? product.name }] : [];
      });
      if (!next.purchasedProducts.length && receipt.amount) return 'قيمة الفاتورة لازم تكون صفر لو مفيش منتجات اتشرَت.';
      next.actualPurchases = receipt.amount / 100;
      next.receipt = 'demo-receipt';
    }
    if (completed(next)) next.commissionPostedAt = order.commissionPostedAt ?? Date.now();
    this.serviceUpdate(order, next, completed(next) ? 'السواق أكمل طلبك.' : 'السواق حدّث حالة طلبك.');
    return '';
  }

  proposeDriverChange(id: number, type: Adjustment['type'], index: number, text: string, amount: number): string {
    const order = this.assigned(id);
    if (!order || order.cancelled || !this.isCurrent(order) || order.stage !== 1 ||
        order.request.kind !== 'shopping' || pendingAdjustment(order)) return 'راجع حالة الطلب وانتظر قرار العميل لو في تعديل معلّق.';
    const changes = order.adjustments ?? [];
    const product = order.request.products[index];
    if (type === 'replacement' && (!product || !text.trim() || order.request.alternatives !== 'ask' ||
        changes.some(item => item.type === type && item.productIndex === index))) return 'اختار منتج وبديل صالحين، وراجع تفضيل العميل.';
    if (type === 'increase' && (!Number.isSafeInteger(amount) || amount <= 0 || amount > 10_000_000)) {
      return 'اكتب قيمة زيادة صحيحة بالجنيه.';
    }
    const change: Adjustment = {
      id: crypto.randomUUID(), type, decision: 'pending', productIndex: type === 'replacement' ? index : undefined,
      replacement: type === 'replacement' ? text.trim() : undefined, extra: type === 'increase' ? amount / 100 : 0,
      text: type === 'increase' ? 'السواق طلب زيادة ' + money(amount / 100) + ' على ميزانية الشراء.' :
        'السواق اقترح «' + text.trim() + '» بدل «' + product.name + '» بنفس الكمية.',
    };
    this.serviceUpdate(order, { ...order, adjustments: [...changes, change] }, 'السواق مستني موافقتك على تعديل محدد للمشتريات.');
    return '';
  }

  sendAsDriver(id: number, text: string): boolean {
    const order = this.assigned(id);
    if (!order || order.cancelled || completed(order) || !text.trim()) return false;
    this.serviceUpdate(order, { ...order, messages: [...order.messages, { from: 'driver', text: text.trim(), time: Date.now() }] },
      'وصلك رد في محادثة الطلب.');
    return true;
  }

  canUseDestination(id: number): boolean {
    const mostRecent = this.driverAssignments().filter(item => completed(item) && item.commissionPostedAt)
      .sort((a, b) => b.commissionPostedAt! - a.commissionPostedAt!)[0];
    return mostRecent?.id === id;
  }

  readyForNewWork(profile: DriverProfile, now = this.now()): boolean {
    return profile.available && profile.status === 'approved' && this.debt(profile.id) < this.platform.policy().debtLimit &&
      this.platform.villageEnabled(this.drivers.village(profile, now)) &&
      !this.commitments(profile.id, -1).some(order => this.isCurrent(order));
  }

  balanceFor(driver: string) {
    if (!this.auth.admin()) return { entries: [] as Order[], charged: 0, paid: 0, debt: 0, adjustments: 0 };
    const entries = this.commissions(driver);
    const charged = entries.reduce((sum, order) => sum + order.commissionPiasters!, 0);
    const paid = this.drivers.paid(driver);
    const adjustments = this.drivers.correctionTotal(driver);
    return { entries, charged, paid, adjustments, debt: Math.max(0, charged + adjustments - paid) };
  }

  adminNotice(phone: string, text: string, link: string, driver = false): void {
    if (!this.auth.admin()) return;
    const records = this.records.value();
    const history = records[phone] ?? EMPTY;
    const notice = this.notice(undefined, text, link);
    this.records.set({ ...records, [phone]: driver
      ? { ...history, driverNotices: [notice, ...(history.driverNotices ?? [])] }
      : { ...history, notices: [notice, ...history.notices] } });
  }

  adminIntervene(id: number, action: 'note' | 'cancel', reason: string): boolean {
    const order = this.adminOrders().find(item => item.id === id);
    if (!order || !reason.trim() || action === 'cancel' && !canCancel(order)) return false;
    const records = { ...this.records.value() };
    const history = records[order.customer];
    const message = action === 'cancel' ? 'الإدارة ألغت الطلب بعد المراجعة.' : 'الإدارة أضافت تحديثًا للطلب.';
    const next = this.recordEvent(order, { ...order, cancelled: action === 'cancel' ? true : order.cancelled }, 'admin', message + ' ' + reason.trim());
    records[order.customer] = { ...history, orders: history.orders.map(item => item.id === id ? next : item),
      notices: [this.notice(id, message), ...history.notices] };
    if (order.accepted?.source === 'driver') this.addDriverNotice(records, order.accepted.driver, id, message);
    this.records.set(records);
    return true;
  }

  useDestination(id: number): boolean {
    const order = this.assigned(id);
    return !!order && this.canUseDestination(id) && this.drivers.setTemporary(order.request.destination.village);
  }
}

