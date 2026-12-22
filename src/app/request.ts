import type { Favorite } from './feedback';
import {PlaceField} from './place-field';
import { Component, ElementRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { payload, Submission, RepeatSource, copyRequest } from './order-api';
import { AccountService, message } from './account.service';
import { CustomerService } from './customer.service';
import { demoRole, isPhone, money, phoneNumber } from './demo';
import { completed, emptyRequest, RequestData, SERVICES, SERVICE_OPTIONS, ServiceKind } from './order.model';
import { OrdersService } from './orders.service';
import { PlatformService, RURAL_FROM, RURAL_TO } from './platform.service';
import { RequestSummary } from './request-summary';

type Draft = { data: RequestData; review: boolean; owner: string; attempt?: Submission; repeatId?: number };
const draftKey = (kind: ServiceKind, rural: boolean, repeat?: number) =>
  (demoRole ? 'wasla.preview.request.' : 'wasla.request.') +
  kind +
  (rural ? '.rural' : '') +
  (repeat ? '.repeat.' + repeat : '');

@Component({
  selector: 'wasla-request',
  imports: [PlaceField, FormsModule, RouterLink, RequestSummary],
  templateUrl: './request.html',
})
export class RequestPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly orderService = inject(OrdersService);
  protected readonly auth = inject(AccountService);
  protected readonly customer = inject(CustomerService);
  protected readonly services = SERVICES;
  protected readonly currency = money;
  protected readonly platform = inject(PlatformService);
  protected readonly limit = () => this.platform.policy().purchaseVerificationLimit;
  protected readonly addressSides = ['pickup', 'destination'] as const;
  protected readonly review = signal(false);
  protected readonly busy = signal(false);
  protected attempt?: Submission;
  protected readonly error = signal('');
  protected readonly repeat = signal(false);
  protected data: RequestData | undefined;
  private repeatId?: number;
  private readonly rural = this.auth.demo && this.route.snapshot.queryParamMap.get('villageDemo') === '1';

  protected readonly source = this.route.snapshot.data['repeat']?.source as RepeatSource | undefined;
  protected readonly sourceError = this.route.snapshot.data['repeat']?.error as string | undefined;
  constructor() {
    if (this.sourceError) return;
    const raw = this.route.snapshot.paramMap.get('kind');
    const kind = SERVICE_OPTIONS.find((option) => option === raw);
    if (!kind) return;
    const query = this.route.snapshot.queryParamMap;
    const original = this.auth.demo
      ? this.orderService
          .orders()
          .find(
            (order) =>
              order.id === Number(query.get('repeat')) && order.request.kind === kind && completed(order),
          )
      : undefined;
    const favorite = this.auth.demo
      ? this.customer.favorites().find((driver) => driver.id === query.get('driver'))
      : undefined;
    const rawDraft = sessionStorage.getItem(draftKey(kind, this.rural, this.source?.id));
    if (rawDraft) {
      try {
        const draft = JSON.parse(rawDraft) as Draft;
        const current = this.auth.current()?.phone;
        if (
          draft.data.kind === kind &&
          (!draft.owner || draft.owner === current) &&
          (!original || draft.repeatId === original.id) &&
          (!this.source || draft.repeatId === this.source.id)
        ) {
          this.data = draft.data;
          this.attempt = draft.attempt;
          this.repeatId = draft.repeatId;
          this.repeat.set(!!draft.repeatId);
          this.review.set(draft.review && !favorite);
          if (favorite) this.data.favorite = favorite.id;
          if (!draft.owner && current) this.saveDraft();
          return;
        }
      } catch {
        sessionStorage.removeItem(draftKey(kind, this.rural, this.source?.id));
      }
    }
    if (this.source) {
      this.data = copyRequest(this.source);
      this.repeatId = this.source.id;
      this.repeat.set(true);
      this.saveDraft();
      return;
    }
    this.data = original
      ? { ...structuredClone(original.request), timing: 'now', scheduledAt: '' }
      : this.rural
        ? {
            ...emptyRequest(kind),
            pickup: { village: RURAL_FROM, landmark: 'بجوار الوحدة الصحية' },
            destination: { village: RURAL_TO, landmark: 'أمام الجمعية الزراعية' },
            proposedPrice: 85,
          }
        : emptyRequest(kind);
    this.repeatId = original?.id;
    this.repeat.set(!!original);
    if (!this.customer.favorites().some((driver) => driver.id === this.data?.favorite))
      this.data.favorite = '';
    if (favorite) this.data.favorite = favorite.id;
    if (original || favorite) this.saveDraft();
  }

  protected readonly savedDrivers = signal<Favorite[]>([]);
  protected readonly checked = signal(false);
  async ngOnInit() {
    if(this.auth.portfolio() && this.data) {
      Object.assign(this.data, {recipientName:'نور عادل',recipientPhone:'01000000004',otherName:'نور عادل',otherPhone:'01000000004'});
    }
    if (this.auth.demo || !this.data || !this.auth.signedIn()) return;
    void this.auth.restore();
    const selected = this.route.snapshot.queryParamMap.get('driver');
    if (selected && !this.source && !this.attempt) {
      this.data.favorite = selected;
      this.data.directToFavorite = true;
      this.review.set(false);
      this.saveDraft();
    }
    try {
      this.savedDrivers.set(await this.auth.call<Favorite[]>('favorites'));
    } catch (e) {
      this.error.set(message(e));
    }
  }

  protected favoriteName(id: string): string {
    if (!this.auth.demo) return this.savedDrivers().find((d) => d.driverId === id)?.name ?? 'السائق المحدد';
    return this.orderService.driver(id).name;
  }

  protected saveDraft(): void {
    const data = this.data;
    if (!data) return;
    const draft: Draft = {
      data,
      attempt: this.attempt,
      review: this.review(),
      owner: this.auth.current()?.phone ?? '',
      repeatId: this.repeatId,
    };
    sessionStorage.setItem(draftKey(data.kind, this.rural, this.source?.id), JSON.stringify(draft));
  }

  protected saveAfterInput(): void {
    queueMicrotask(() => this.saveDraft());
  }

  protected setAddress(side: 'pickup' | 'destination', id: string): void {
    const address = this.customer.addresses().find((item) => item.id === id);
    if (!address || !this.data) return;
    const { label, id: addressId, ...point } = address;
    this.data[side] = { ...point };
    this.saveDraft();
  }

  protected changePlace(side:'pickup'|'destination', village:string){
    if(!this.data)return;
    Object.assign(this.data[side],{village,villageId:undefined,area:undefined,zoneId:undefined,dispatchVillage:undefined});
    this.saveDraft();
  }

  protected routeWarning(data: RequestData) {
    if (this.auth.demo) return '';
    for (const point of [data.pickup, data.destination]) {
      if (point.villageId && this.platform.area(point.village)?.id !== point.villageId)
        return 'اسم القرية اتغيّر. اختار القرية الحالية وراجع العنوان.';
      if (point.village && this.platform.area(point.village) && !this.platform.villageEnabled(point.village))
        return 'الخدمة موقوفة في ' + point.village + ' حاليًا. اختار قرية متاحة، العنوان المحفوظ مش هيتغيّر.';
    }
    if(data.pickup.zoneId&&!this.platform.area(data.pickup.village)){
      const zone=this.platform.villages().find(v=>v.id===data.pickup.zoneId);
      if(!zone || !this.platform.villageEnabled(zone.name))return 'نطاق الانطلاق غير متاح. اختار نطاق تاني أو التوزيع التلقائي.';
      return this.platform.routeIssue(zone.name,data.destination.village);
    }
    return data.pickup.village && data.destination.village
      ? this.platform.routeIssue(data.pickup.village, data.destination.village)
      : '';
  }

  protected addProduct(): void {
    this.data?.products.push({ name: '', quantity: 1 });
    this.saveDraft();
  }
  protected removeProduct(index: number): void {
    this.data?.products.splice(index, 1);
    this.saveDraft();
  }

  protected needsVerification(data: RequestData): boolean {
    return (
      data.kind === 'shopping' &&
      data.budget > this.limit() &&
      this.auth.current()?.verification !== 'verified'
    );
  }

  protected draftUrl(kind: ServiceKind): string {
    return (
      '/request/' +
      kind +
      '?resume=1' +
      (this.rural ? '&villageDemo=1' : '') +
      (this.source ? '&repeat=' + this.source.id : '')
    );
  }

  protected edit(): void {
    this.review.set(false);
    this.error.set('');
    this.saveDraft();
    this.focusTitle();
  }

  private focusTitle(): void {
    requestAnimationFrame(() => this.host.nativeElement.querySelector('h1')?.focus());
  }

  private validate(data: RequestData): string {
    const issue = this.routeWarning(data) || this.platform.requestIssue(data);
    if (issue) return issue;
    const required = [data.pickup.village, data.destination.village];
    const precise = (amount: number) =>
      Number.isSafeInteger(Math.round(amount * 100)) && Math.round(amount * 100) / 100 === amount;
    if (!precise(data.proposedPrice) || (data.kind === 'shopping' && !precise(data.budget)))
      return 'اكتب المبالغ بالجنيه لحد منزلتين عشريتين.';
    if (data.kind === 'parcel') required.push(data.parcelDescription, data.recipientName);
    if (data.kind === 'shopping') required.push(...data.products.map((product) => product.name));
    if (data.forOther) required.push(data.otherName);
    if (required.some((value) => !value.trim())) return 'كمّل العناوين والبيانات المطلوبة.';
    if (
      (data.forOther && !isPhone(data.otherPhone)) ||
      (data.kind === 'parcel' && !isPhone(data.recipientPhone))
    ) {
      return 'راجع رقم الموبايل. لازم يكون رقم مصري من ١١ رقم.';
    }
    if (
      this.auth.demo &&
      data.timing === 'scheduled' &&
      !(new Date(data.scheduledAt).getTime() > Date.now())
    ) {
      return 'اختار تاريخ ووقت للحجز بعد الوقت الحالي.';
    }
    if (!Number.isFinite(data.proposedPrice) || data.proposedPrice < 1 || data.proposedPrice > 100_000) {
      return 'اكتب سعر مقترح صحيح بين ١ و١٠٠ ألف جنيه.';
    }
    if (
      data.kind === 'ride' &&
      (!Number.isInteger(data.passengers) || data.passengers < 1 || data.passengers > 20)
    ) {
      return 'حدّد عدد ركاب من ١ إلى ٢٠.';
    }
    if (
      data.kind === 'shopping' &&
      (!Number.isFinite(data.budget) ||
        data.budget < 1 ||
        data.budget > 100_000 ||
        data.products.length > 100 ||
        !data.products.length ||
        data.products.some(
          (item) => !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999,
        ))
    ) {
      return 'راجع ميزانية المشتريات وكميات المنتجات.';
    }
    return '';
  }

  protected async openReview(data: RequestData) {
    if (this.busy()) return;
    const error = this.validate(data);
    this.error.set(error);
    if (error) return;
    this.checked.set(false);
    if (!this.auth.demo && data.favorite && this.auth.signedIn() && !this.needsVerification(data)) {
      const body = payload(data, this.platform);
      this.busy.set(true);
      try {
        await this.auth.call('favorites/check', body);
        if (JSON.stringify(body) !== JSON.stringify(payload(data, this.platform))) return;
        this.checked.set(true);
      } catch (e) {
        this.error.set(message(e));
        return;
      } finally {
        this.busy.set(false);
      }
    }
    this.review.set(true);
    this.saveDraft();
    this.focusTitle();
  }

  protected async submit(data: RequestData) {
    if (this.busy()) return;
    const error = this.attempt ? '' : this.validate(data);
    this.error.set(error);
    if (error) return;
    if (!this.auth.signedIn()) {
      this.saveDraft();
      void this.router.navigate(['/login'], { queryParams: { next: this.draftUrl(data.kind) } });
      return;
    }
    if (!this.auth.demo) {
      this.busy.set(true);
      this.attempt ??= { key: crypto.randomUUID(), body: payload(data, this.platform) };
      try {
        this.saveDraft();
        const saved = await this.auth.call<{ id: number }>('orders', this.attempt.body, this.attempt.key);
        this.attempt = undefined;
        sessionStorage.removeItem(draftKey(data.kind, this.rural, this.source?.id));
        if (this.source) await this.router.navigate(['/orders', saved.id], { replaceUrl: true });
        else await this.router.navigate(['/orders'], { queryParams: { created: saved.id } });
      } catch (e) {
        if (
          e instanceof HttpErrorResponse &&
          e.status >= 400 &&
          e.status < 500 &&
          ![401, 408, 429].includes(e.status)
        ) {
          this.attempt = undefined;
          this.checked.set(false);
          this.saveDraft();
          this.error.set(message(e));
          if(e.error?.error==='identity')void this.auth.restore();
          await this.platform.refresh();
        } else this.error.set('ما قدرناش نأكد نتيجة الإرسال. المسوّدة محفوظة. أعد المحاولة بنفس الطلب.');
      } finally {
        this.busy.set(false);
      }
      return;
    }
    const request: RequestData = {
      ...structuredClone(data),
      recipientPhone: phoneNumber(data.recipientPhone),
      favorite: this.customer.favorites().some((driver) => driver.id === data.favorite) ? data.favorite : '',
      directToFavorite: !!data.favorite && !!data.directToFavorite,
      otherPhone: data.forOther ? phoneNumber(data.otherPhone) : '',
      otherName: data.forOther ? data.otherName.trim() : '',
      scheduledAt: data.timing === 'scheduled' ? new Date(data.scheduledAt).toISOString() : '',
    };
    const id = this.orderService.create(request);
    if (!id) {
      this.error.set(
        this.needsVerification(data)
          ? 'كمّل التوثيق قبل إرسال الطلب.'
          : 'راجع ميعاد الحجز والسائق المفضل قبل إرسال الطلب.',
      );
      return;
    }
    sessionStorage.removeItem(draftKey(data.kind, this.rural, this.source?.id));
    void this.router.navigate(['/orders'], { queryParams: { created: id } });
  }
}
