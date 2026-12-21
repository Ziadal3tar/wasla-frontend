import {Devices} from './devices';
import {Identity} from './identity';
import {Discipline} from './discipline';
import {Tickets} from './tickets';
import {Inbox} from './inbox';
import {Favorites} from './feedback';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideBell, LucideClipboardList, LucideDynamicIcon, LucideHeart, LucideMapPin, LucideMessageCircle, LucideShieldCheck,
} from '@lucide/angular';
import { AccountService, message, Verification } from './account.service';
import { CustomerService, SavedAddress } from './customer.service';
import { dateTime, money, number } from './demo';
import { addressText, SERVICES, SERVICE_OPTIONS } from './order.model';
import { OrdersService } from './orders.service';
import { DriverService } from './driver.service';
import { PlatformService } from './platform.service';
import { DriverNav } from './driver-nav';

type Page = 'account' | 'addresses' | 'favorites' | 'notifications' | 'verification' | 'support' | 'violations';
const TITLES = {
  account: ['حسابي', 'عدّل بياناتك وادخل على عناوينك، سواقينك المفضلين وتوثيق الحساب.'],
  addresses: ['العناوين المحفوظة', 'احفظ القرية أو المنطقة والعلامة المميزة عشان تختارهم بسرعة عند الطلب.'],
  favorites: ['السواقين المفضلين', 'اختار سواق مفضل وقت الطلب. هتراجع العرض والسعر قبل التأكيد.'],
  notifications: ['الإشعارات', 'تابع العروض وآخر تحديثات طلباتك.'],
  verification: ['حالة التوثيق', 'التوثيق مطلوب لما ميزانية المشتريات تعدّي الحد التجريبي.'],
  violations: ['المخالفات والاعتراضات','راجع القرارات المرتبطة بحسابك.'],
  support: ['الدعم والشكاوى', 'افتح طلب دعم وتابع رقمه من هنا.'],
} as const;
const VERIFICATION: Record<Verification, string> = {
  unverified: 'غير موثّق', pending: 'قيد المراجعة', verified: 'موثّق', 'needs-info': 'مطلوب استكمال', rejected: 'مرفوض',
};

@Component({
  selector: 'wasla-customer',
  imports: [Devices,Identity,Discipline, Tickets,Inbox, Favorites, FormsModule, RouterLink, LucideDynamicIcon, DriverNav],
  templateUrl: './customer.html',
})
export class CustomerPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly auth = inject(AccountService);
  protected readonly customer = inject(CustomerService);
  protected readonly orders = inject(OrdersService);
  protected readonly mode = this.route.snapshot.data['page'] as Page;
  protected readonly title = TITLES[this.mode];
  protected readonly date = dateTime;
  protected readonly address = addressText;
  protected readonly number = number;
  protected readonly currency = money;
  protected readonly platform = inject(PlatformService);
  protected readonly limit = () => this.platform.policy().purchaseVerificationLimit;
  protected readonly driverStore = inject(DriverService);
  protected readonly drivers = computed(() => this.driverStore.directory()
    .filter(driver => driver.phone !== this.auth.current()?.phone));
  protected readonly driverMode = !!this.route.snapshot.data['driver'];
  protected readonly tickets = computed(() => this.customer.tickets().filter(ticket => this.driverMode === (ticket.source === 'driver')));
  protected readonly services = SERVICES;
  protected readonly serviceKinds = SERVICE_OPTIONS;
  protected readonly labels = VERIFICATION;
  protected readonly feedback = signal('');
  protected readonly links = [
    { path: '/orders', title: 'طلباتي', icon: LucideClipboardList, text: 'العروض والطلبات ومواعيد الحجز' },
    { path: '/notifications', title: 'الإشعارات', icon: LucideBell, text: 'آخر تحديثات طلباتك' },
    { path: '/addresses', title: 'العناوين المحفوظة', icon: LucideMapPin, text: 'البيت والشغل وأماكنك المتكررة' },
    { path: '/favorites', title: 'السواقين المفضلين', icon: LucideHeart, text: 'اختار سواق تفضّل توصلك عروضه' },
    { path: '/verification', title: 'حالة التوثيق', icon: LucideShieldCheck, text: 'التوثيق لطلبات المشتريات الكبيرة' },
    { path: '/support', title: 'الدعم والشكاوى', icon: LucideMessageCircle, text: 'اطلب المساعدة وتابع شكاويك' },
  ];
  protected readonly resume = this.resumePath(this.route.snapshot.queryParamMap.get('next'));
  protected readonly cancellation = this.route.snapshot.queryParamMap.get('reason') === 'cancel';
  protected readonly linkedOrder = computed(() => (this.driverMode ? this.orders.driverAssignments() : this.orders.orders()).find(order =>
    order.id === Number(this.route.snapshot.queryParamMap.get('order'))));
  protected readonly editing = signal<string | null>(null);
  protected label = '';
  protected village = '';
  protected landmark = this.auth.portfolio() ? 'ميدان المحطة' : '';
  protected street=this.auth.portfolio() ? 'شارع الربيع' : '';
  protected notes='';
  protected name = this.auth.current()?.name ?? '';
  protected subject = this.cancellation ? 'طلب إلغاء بعد بدء التنفيذ' : this.linkedOrder() ? 'شكوى عن الطلب' : '';
  protected description = '';
  protected urgent = this.route.snapshot.queryParamMap.get('reason') === 'incident';
  protected evidence = false;
  protected verificationEvidence = false;

  private resumePath(path: string | null): string {
    return path && /^\/request\/(ride|parcel|shopping)\?resume=1(?:&villageDemo=1)?(?:&repeat=\d+)?$/.test(path) ? path : '';
  }

  protected recoveryPassword='';
  protected async issueRecovery(){
    if(this.saving())return;
    this.saving.set(true);
    this.feedback.set('');
    try { await this.auth.recover('recovery-code',{password:this.recoveryPassword}); }
    catch(e){this.feedback.set(message(e))}
    finally{this.recoveryPassword='';this.saving.set(false)}
  }
  protected saving = signal(false);
  protected async saveName() {
    if (!this.name.trim()) { this.feedback.set('اكتب اسمك الأول.'); return; }
    if(this.saving())return;
    this.saving.set(true);
    try { await this.auth.updateName(this.name); }
    catch(e){this.feedback.set(message(e));return}
    finally{this.saving.set(false)}
    this.name = this.name.trim();
    this.feedback.set('حفظنا اسمك.');
  }

  protected async verify(){
    if(this.saving())return;
    this.saving.set(true);
    try { await this.auth.requestVerification(); this.feedback.set('الطلب اتبعت للمراجعة.') }
    catch(e){this.feedback.set(message(e))}
    finally{this.saving.set(false)}
  }

  protected editAddress(address: SavedAddress): void {
    this.editing.set(address.id);
    this.label = address.label;
    this.village = address.village;
    this.landmark = address.landmark;
    this.street=address.street??'';
    this.notes=address.notes??'';
    document.getElementById('address-name')?.focus();
  }

  protected clearAddress(): void {
    this.editing.set(null);
    this.notes=this.label=this.village='';
    this.street=this.auth.portfolio() ? 'شارع الربيع' : '';
    this.landmark=this.auth.portfolio() ? 'ميدان المحطة' : '';
  }

  protected async saveAddress(){
    if(this.saving())return;
    const village=this.platform.area(this.village);
    if(!this.auth.demo&&(!village||!this.street.trim())){
      this.feedback.set('اختار القرية من القائمة واكتب العنوان التفصيلي.');return;
    }
    const address = { label: this.label.trim(), village: this.village.trim(), landmark: this.landmark.trim() };
    if (!address.label || !address.village || !address.landmark) {
      this.feedback.set('كمّل الاسم والقرية والعلامة المميزة.');
      return;
    }
    this.saving.set(true);
    try{
    await this.customer.saveAddress({...address,street:this.street.trim(),notes:this.notes.trim(),villageId:village?.id}, this.editing() ?? undefined);
    this.clearAddress();
    this.feedback.set('العنوان اتحفظ.');
    }catch(e){this.feedback.set(message(e))}finally{this.saving.set(false)}
  }

  protected async removeAddress(id: string) {
    if(this.saving()||!window.confirm('تحذف العنوان المحفوظ؟ الطلبات السابقة هتفضل زي ما هي.'))return;
    this.saving.set(true);
    try{
    await this.customer.removeAddress(id);
    if (this.editing() === id) this.clearAddress();
    this.feedback.set('العنوان اتحذف.');
    }catch(e){this.feedback.set(message(e))}finally{this.saving.set(false)}
  }

  protected ticket(): void {
    const id = this.customer.addTicket(this.subject, this.description, this.linkedOrder()?.id, this.driverMode ? 'driver' : undefined, this.urgent, this.evidence);
    if (!id) { this.feedback.set('اكتب موضوع الشكوى ووصف المشكلة.'); return; }
    this.feedback.set('طلب الدعم اتسجّل برقم ' + id + '.');
    this.description = '';
    this.evidence = false;
    if (!this.linkedOrder()) this.subject = '';
  }
}

