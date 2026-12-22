import { computed, inject, Injectable, isDevMode, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CanActivateFn, Router } from '@angular/router';
import { DEMO_DRIVER, DRIVERS, demoRole, persist } from './demo';
import type { DriverProfile } from './driver.model';

export type Verification = 'unverified' | 'pending' | 'verified' | 'needs-info' | 'rejected';
export type Account = {
  phone: string;
  name: string;
  verification: Verification;
  verificationNote?: string;
  verificationAt?: number;
};
export type Member = Account & {
  id: string;
  phoneVerified: boolean;
  role: 'customer' | 'admin';
  permissions?: {identity:boolean;review:boolean;operations:boolean;finance:boolean};
  suspended: boolean;
  version: number;
  driver: DriverProfile | null;
};
const examples: Record<string, Account> = Object.fromEntries(
  [{ name: 'عميل وصلة', phone: '01000000000' }, ...DRIVERS].map(({ phone, name }) => [
    phone,
    { phone, name, verification: 'unverified' },
  ]),
);
const errors: Record<string, string> = {
  demoText:'استخدم نصًا تجريبيًا من غير أرقام تواصل أو بريد أو روابط.',
  tourOnly:'هذا الإجراء محمي في نسخة العرض. استخدم الحسابات والبيانات التجريبية فقط.',
  factor:'افتح التحقق بخطوتين وأدخل رمزًا جديدًا من تطبيق المصادقة.',
  enroll:'راجع مسؤول التشغيل لتهيئة تطبيق المصادقة.',
  provider:'خدمة توثيق الهاتف غير متاحة الآن.',
  phoneCode:'لم يتم تأكيد الرمز. راجع الرمز وحاول مرة أخرى.',
  route:'المسار غير متاح في الاتجاه ده حاليًا. عدّل عنوان الانطلاق أو الوصول.',
  village:'القرية أو المنطقة موقوفة حاليًا. اختار قرية متاحة.',
  shareClosed:'المشاركة متاحة بعد اختيار السائق وأثناء الخدمة فقط.',
  stalePolicy:'اتغيّرت الإعدادات. حدّث الصفحة قبل الحفظ.',
  addressMissing:'العنوان غير موجود في حسابك. حدّث القائمة.',
  addressVillage:'راجع اسم المكان أو نطاق الخدمة.',
  dispatchZone:'تعذّر تحديد نطاق مناسب. اختار أقرب نطاق خدمة للانطلاق.',
  renamed:'اسم القرية اتغيّر. راجع العنوان واختار الاسم الحالي.',
  villageName:'اسم القرية مسجّل بالفعل.',
  service:'الخدمة موقوفة حاليًا للطلبات الجديدة.',
  schedule:'اختار ميعاد قادم بتوقيت مصر خارج ساعات تغيير التوقيت المتكررة أو غير الموجودة.',
  identity:'ميزانية المشتريات تحتاج مراجعة الهوية قبل الإرسال.',
  budget:'ميزانية المشتريات تتجاوز الحد الأقصى الحالي.',
  missing:'الطلب مش موجود أو مش تابع لحسابك.',
  keyConflict:'محاولة الإرسال دي اتسجلت ببيانات مختلفة. راجع طلباتك قبل إنشاء طلب جديد.',
  credentials: 'رقم الموبايل أو كلمة المرور مش صح أو الحساب موقوف.',
  duplicate: 'الرقم مسجّل بالفعل. جرّب تسجيل الدخول.',
  slow: 'محاولات كتير. استنى شوية وجرّب تاني.',
  recovery: 'الرقم أو كود الاسترداد غير صحيح، أو الكود اتستخدم قبل كده.',
  password: 'كلمة المرور الحالية غير صحيحة.',
  input: 'راجع البيانات المطلوبة.',
  stale: 'الحالة اتغيرت. راجع البيانات وحدّث الصفحة.',
  orderingBlocked:'إنشاء طلبات جديدة متوقف. راجع المخالفات والاعتراضات من حسابي.',
  drivingBlocked:'في إيقاف قيادة سارٍ. راجع المخالفات والاعتراضات.',
  alreadyAppealed:'سبق تقديم اعتراضك على هذا القرار.',
  safetyHold:'تقدّم التنفيذ متوقّف لحين مراجعة السلامة.',
  incidentExists:'سبق تسجيل قرار لهذه الواقعة. حدّث السجل.',
  priorEffect:'تم تنفيذ أثر سابق للشكوى. سجّل نتيجة المراجعة دون تكرار الأثر.',
  caseChanged:'حالة الشكوى اتغيّرت. راجع التحديث قبل المتابعة.',
  caseAmount:'راجع مبلغ التخفيض وعمولة الطلب المتاحة.',
  incidentClosed:'الخدمة انتهت. اختار سبب شكوى آخر.',
  appealExpired:'انتهت مهلة الاعتراض.',
  expired: 'الجلسة انتهت. ادخل تاني.',

  debtLimit:'بلغت حد المديونية. راجع المالية والتسويات.',
  chatClosed:'الطلب اتقفل. المحادثة متاحة للقراءة فقط.',
  documentChanged:'اتغيرت نسخة المستند أو حالتها. حدّث القائمة وراجع النسخة الحالية.',
  documentMissing:'المستند غير متاح.',
  identityDate:'اختار تاريخ انتهاء صالح حسب توقيت مصر.',
  inspectFirst:'افتح النسخة الحالية وراجعها قبل القرار.',
  proof:'اختار صورة PNG أو JPEG سليمة، بحد أقصى ٢ ميجابايت و١٢ مليون بكسل.',
  settlementAmount:'راجع المبلغ مقابل الدين الحالي. التسوية الجزئية لازم تكون أقل منه والكاملة تساويه.',
  methodChanged:'وسيلة التحصيل اتغيّرت. راجع البيانات الجديدة قبل الإرسال.',
  reference:'راجع مرجع التحويل وطابقه مع الطلب.',
  reviewed:'صدر قرار على الطلب بالفعل. راجع الحالة الحالية.',
  exceedsDebt:'المبلغ أكبر من المديونية الحالية. لم يُخصم أي مبلغ. راجع الحركة مع السائق.',
  duplicateTransfer:'سبق اعتماد نفس التحويل لوسيلة التحصيل دي. الطلب ما زال قيد المراجعة.',
  revision:'الحالة أو نسخة الاقتراح اتغيّرت. راجع التفاصيل قبل المحاولة.',
  transition:'الإجراء غير متاح في المرحلة الحالية.',
  occupied:'أنهِ الالتزام الجاري الأول.',
  early:'موعد الحجز لسه ما جاش.',
  notLate:'شرط الإلغاء بسبب التأخير لسه مش متحقق.',
  pending:'انتظر قرار العميل أو اسحب التعديل الأول.',
  items:'راجع الأصناف والكميات وسياسة البدائل.',
  orderCancelled:'الطلب ملغي. مش ممكن تقديم عرض أو تأكيده.',
  assigned:'الطلب اتأكد بالفعل. راجع تفاصيل الاختيار.',
  quoteExpired:'صلاحية العرض انتهت. راجع العروض المتاحة.',
  quoteChanged:'العرض اتغيّر. راجع السعر ووقت الوصول قبل ما تختار تاني.',
  declinedPublic:'سبق ورفضت الطلب ده.',
  invitationChanged:'حالة الطلب المباشر اتغيّرت. راجع آخر تحديث.',
  alreadyRated:'التقييم محفوظ بالفعل. حدّث الصفحة لمراجعته.',
  notCompleted:'التقييم والمفضلة متاحين بعد اكتمال الطلب.',
  ineligible:'السائق غير متاح للطلب أو وقت الوصول يتعارض مع موعد آخر.',
  forbidden: 'الحساب مش مسموح له بالإجراء ده.',
};
export function message(e: unknown) {
  return (e instanceof HttpErrorResponse && errors[e.error?.error]) || 'تعذّر الاتصال بالخدمة. جرّب تاني.';
}

@Injectable({ providedIn: 'root' })
export class AccountService {
  private http = inject(HttpClient);
  private router = inject(Router);
  readonly dev = isDevMode();
  readonly demo = !!demoRole;
  readonly remote = signal<Member | undefined>(undefined);
  readonly recoveryCode = signal('');
  readonly warning = signal('');
  private generation = 0;
  private users = persist<Record<string, Account>>('preview-accounts', examples);
  private phone =
    demoRole === 'driver' ? DEMO_DRIVER : demoRole === 'rural-driver' ? '01000000014' : '01000000000';
  readonly admin = computed(() => (this.demo ? demoRole === 'admin' : this.remote()?.role === 'admin'));
  readonly current = computed<Account | undefined>(() =>
    this.admin() ? undefined : this.demo ? this.users.value()[this.phone] : this.remote(),
  );
  readonly signedIn = computed(() => !!this.current());
  readonly adminUsers = computed(() => (this.demo && this.admin() ? Object.values(this.users.value()) : []));

  readonly tour=signal<{restore?:boolean;socketOrigin?:string;visitors:{phone:string;password:string;role:string}[];phrases:string[]}>({visitors:[],phrases:[]});
  readonly portfolio=computed(()=>this.tour().visitors.length>0);
  async init() {
    if (this.demo) return;
    await this.call<ReturnType<typeof this.tour>>('portfolio').then(r=>this.tour.set(r)).catch(()=>{});
    if(!this.portfolio()||this.tour().restore!==false)await this.restore(true);
    window.addEventListener('focus', () => void this.restore());
    setInterval(() => {
      if (!document.hidden && this.remote()) void this.restore();
    }, 30000);
  }
  async restore(initial = false) {
    const seq = ++this.generation;
    try {
      const user = await firstValueFrom(this.http.get<Member>('/api/me', { timeout: 6000 }));
      if (seq !== this.generation) return;
      const prev = this.remote();
      this.warning.set('');
      if (!initial && prev?.id !== user.id) {
        location.reload();
        return;
      }
      this.remote.set(user);
      if (
        prev?.driver?.status === 'approved' &&
        user.driver?.status !== 'approved' &&
        /^\/drive(?:\/|$)/.test(this.router.url) &&
        !(user.driver?.status==='suspended' && /^\/drive\/(support|violations|notifications|profile|finance)(?:[?#]|$)/.test(this.router.url))
      )
        void this.router.navigateByUrl('/drive/join');
    } catch (e) {
      if (seq !== this.generation) return;
      if (e instanceof HttpErrorResponse && e.status === 401) {
        if (this.remote()) this.expire();
        else if (!initial) this.warning.set('');
      } else this.warning.set(message(e));
    }
  }
  private closeAlerts() {
    navigator.serviceWorker?.controller?.postMessage({type:'wasla:clear'});
  }
  private expire() {
    this.closeAlerts();
    ++this.generation;
    this.remote.set(undefined);
    this.recoveryCode.set('');
    this.warning.set('الجلسة انتهت. ادخل تاني.');
    void this.router.navigateByUrl('/login');
  }
  async call<T>(path: string, body?: unknown, key?:string): Promise<T> {
    if (this.demo) throw Error('Preview');
    try {
      return await firstValueFrom(
        this.http.request<T>(body === undefined ? 'GET' : 'POST', '/api/' + path, { body, timeout: this.portfolio()&&path==='auth/login'?55000:12000, headers:key?{'Idempotency-Key':key}:undefined }),
      );
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 401 && !path.startsWith('auth/')) this.expire();
      throw e;
    }
  }
  async account(path: string, body: unknown) {
    const { recoveryCode, ...user } = await this.call<Member & { recoveryCode?: string }>(path, body);
    if (path.startsWith('auth/')) this.closeAlerts();
    if (path === 'auth/register' && recoveryCode) this.recoveryCode.set(recoveryCode);
    const previous = this.remote();
    if (
      !path.startsWith('auth/') &&
      (!previous || previous.id !== user.id || previous.version > user.version)
    )
      return;
    ++this.generation;
    this.remote.set(user);
    this.warning.set('');
  }
  async recover(path: 'auth/reset' | 'recovery-code', body: unknown) {
    const owner = this.remote()?.id;
    const result = await this.call<{ recoveryCode: string }>(path, body);
    if (this.remote()?.id === owner) this.recoveryCode.set(result.recoveryCode);
  }
  async checkDriver() {
    try {
      const driver = await this.call<DriverProfile>('driver/me');
      const account = this.remote();
      if (!account || account.id !== driver.id) return false;
      if (account.driver?.status !== 'approved') await this.restore();
      return this.remote()?.driver?.status === 'approved';
    } catch {
      await this.restore();
      return false;
    }
  }
  preview(role: string) {
    if (!this.dev || this.remote()) return;
    sessionStorage.setItem('wasla.preview', role);
    location.assign(
      role === 'admin'
        ? '/admin'
        : role === 'rural-customer'
          ? '/request/ride?villageDemo=1'
          : role.includes('driver')
            ? '/drive'
            : '/orders',
    );
  }
  async logout() {
    try {
      if (this.demo) {
        sessionStorage.removeItem('wasla.preview');
        location.assign('/');
        return;
      }
      await this.call('logout', {});
      this.closeAlerts();
      this.recoveryCode.set('');
      ++this.generation;
      this.remote.set(undefined);
      await this.router.navigateByUrl(this.portfolio()?'/login':'/');
    } catch (e) {
      this.warning.set(message(e));
    }
  }
  private save(a: Account) {
    this.users.set({ ...this.users.value(), [a.phone]: a });
  }
  async updateName(name: string) {
    if (this.demo) this.save({ ...this.current()!, name: name.trim() });
    else await this.account('name', { name });
  }
  async requestVerification() {
    if (this.demo)
      this.save({
        ...this.current()!,
        verification: 'pending',
        verificationAt: Date.now(),
        verificationNote: undefined,
      });

  }
  reviewVerification(phone: string, status: 'verified' | 'needs-info' | 'rejected', reason: string) {
    const a = this.users.value()[phone];
    if (!this.demo || !this.admin() || !reason.trim() || a?.verification !== 'pending') return false;
    this.save({ ...a, verification: status, verificationNote: reason.trim(), verificationAt: Date.now() });
    return true;
  }
}
export const customerOnly: CanActivateFn = (_, state) => {
  const auth = inject(AccountService);
  return (
    auth.signedIn() ||
    (auth.admin()
      ? inject(Router).parseUrl('/admin')
      : inject(Router).createUrlTree(['/login'], { queryParams: { next: state.url } }))
  );
};
