import { computed, inject, Injectable,signal } from '@angular/core';
import { AccountService,message } from './account.service';
import { DEMO, persist } from './demo';
import { villageKey } from './driver.model';
import { RequestData, SERVICES, SERVICE_OPTIONS, ServiceKind } from './order.model';

export type Policy = {
  commissionPiasters: Record<ServiceKind, number>; freeDays: number; debtLimit: number;
  purchaseVerificationLimit: number; purchaseMax: number; offerMinutes: number; directMinutes: number;
  serviceMinutes: Record<ServiceKind, number>; transferMinutes: number; latenessMinutes: number;
  temporaryVillageMinutes: number; enabled: Record<ServiceKind, boolean>; updatedAt: number; freeFrom: number;
};
export type Village = { id: string; name: string; area: string; enabled: boolean; restricted: boolean };
export type Corridor = { from: string; to: string; enabled: boolean };
export type PlatformContent = {
  contact: string; supportHours: string; faq: string; policies: string;
  driverBadge: string; documentsBadge: string; ratingBadge: string; minRating: number;
};
export type HelpText=Pick<PlatformContent,'contact'|'supportHours'|'faq'|'policies'>;
export type Publication={version:number; content:HelpText};
export type AuditEntry = { id: string; actor: string; time: number; action: string; target: string; reason: string; change: string };

type Coverage={version:number;policy:Policy;villages:Village[];routes:Corridor[];pausedRegions:string[]};
function convertLimits(policy:Policy,factor:number){
 return {...policy,purchaseMax:Math.round(policy.purchaseMax*factor*100)/100,purchaseVerificationLimit:Math.round(policy.purchaseVerificationLimit*factor*100)/100};
}
const DEFAULT: Policy = {
  commissionPiasters: { ...DEMO.commissionPiasters }, serviceMinutes: { ...DEMO.serviceMinutes },
  freeDays: 0, debtLimit: DEMO.debtLimit, purchaseVerificationLimit: DEMO.purchaseVerificationLimit, purchaseMax: 100000,
  offerMinutes: DEMO.offerMinutes, directMinutes: DEMO.directMinutes, transferMinutes: DEMO.transferMinutes,
  latenessMinutes: 30, temporaryVillageMinutes: DEMO.temporaryVillageMinutes,
  enabled: { ride: true, parcel: true, shopping: true }, updatedAt: 0, freeFrom: 0,
};
export const RURAL_FROM = 'كفر النور';
export const RURAL_TO = 'العزبة الجديدة';
const VILLAGES: Village[] = [
  { id: 'maadi', name: 'المعادي', area: 'القاهرة', enabled: true, restricted: false },
  { id: 'helwan', name: 'حلوان', area: 'القاهرة', enabled: true, restricted: false },
  { id: 'dokki', name: 'الدقي', area: 'الجيزة', enabled: true, restricted: false },
  { id: 'rural-a', name: RURAL_FROM, area: 'ريف الدلتا · تجربة', enabled: true, restricted: true },
  { id: 'rural-b', name: RURAL_TO, area: 'ريف الدلتا · تجربة', enabled: true, restricted: true },
];
const ROUTES: Corridor[] = [{ from: 'rural-a', to: 'rural-b', enabled: true }, { from: 'rural-b', to: 'rural-a', enabled: true }];
const CONTENT: PlatformContent = {
  contact: 'الدعم داخل المعاينة', supportHours: 'السبت إلى الخميس، ٩ صباحًا إلى ٦ مساءً (تجريبي)',
  faq: 'إزاي أتابع طلبي؟\nافتح طلباتي واعرض آخر حالة للطلب.\n\nإزاي أبلّغ عن مشكلة؟\nافتح الدعم من تفاصيل الطلب.',
  policies: 'الطلبات والعروض والتسويات في المعاينة بيانات محلية تجريبية. اكتب بيانات وهمية فقط.',
  driverBadge: 'سائق معتمد', documentsBadge: 'مستند تجريبي مراجع', ratingBadge: 'تقييم مميز', minRating: 4.5,
};

@Injectable({ providedIn: 'root' })
export class PlatformService {
  private readonly auth = inject(AccountService);
  private readonly policies = persist<Policy>('platform-policy', DEFAULT);
  private readonly areas = persist<Village[]>('platform-villages', VILLAGES);
  private readonly regionOff = persist<string[]>('platform-paused-regions', []);
  private readonly corridors = persist<Corridor[]>('platform-corridors', ROUTES);
  private readonly articles = persist<PlatformContent>('platform-content', CONTENT);
  private readonly log = persist<AuditEntry[]>('platform-audit', []);
  readonly demo=this.auth.demo;
  private remote=signal<Coverage|null>(null);
  readonly loadError=signal('');
  readonly policy=computed(()=>this.demo?this.policies.value():this.remote()?.policy??DEFAULT);
  readonly villages=computed(()=>this.demo?this.areas.value():this.remote()?.villages??[]);
  readonly routes=computed(()=>this.demo?this.corridors.value():this.remote()?.routes??[]);
  readonly pausedRegions=computed(()=>this.demo?this.regionOff.value():this.remote()?.pausedRegions??[]);
  private accept(state:Coverage){
    if(state.version >= (this.remote()?.version??0)) this.remote.set({...state,policy:convertLimits(state.policy,0.01)});
    this.loadError.set('');
  }
  async refresh(){
    if(!this.demo){
      try{this.accept(await this.auth.call<Coverage>('coverage'))}
      catch(e){this.loadError.set(message(e))}
    }
    return true;
  }
  async configure(kind:'region'|'village'|'route'|'policy',data:unknown,reason:string){
    this.accept(await this.auth.call<Coverage>('admin/coverage',{kind,data:kind==='policy'?convertLimits(data as Policy,100):data,reason,version:this.remote()?.version}));
    return true;
  }
  readonly regions = computed(() => [...new Set(this.villages().map(item => item.area))]);
  readonly content = computed(()=>this.demo?this.articles.value():{
    contact:'',supportHours:'',faq:'',policies:'',driverBadge:'',documentsBadge:'',ratingBadge:'',minRating:0
  });
  async readHelp():Promise<Publication>{
    if(this.demo)return {version:0,content:this.content()};
    return this.auth.call<Publication>('help');
  }
  publishHelp(version:number,preview:HelpText,reason:string){
    const {contact,supportHours,faq,policies}=preview;
    return this.auth.call<Publication>('admin/help',{version,content:{contact,supportHours,faq,policies},reason});
  }
  readonly audit = computed(() => this.auth.admin() ? this.log.value() : []);

  writeAudit(action: string, target: string, reason: string, change: string): void {
    if (!this.auth.admin() || !reason.trim()) return;
    this.log.set([{ id: crypto.randomUUID(), actor: 'مسؤول المنصة', time: Date.now(), action, target,
      reason: reason.trim().slice(0, 300), change }, ...this.log.value()]);
  }

  commission(kind: ServiceKind, at = Date.now()): number {
    const rule = this.policy();
    return at < rule.freeFrom + rule.freeDays * 86_400_000 ? 0 : rule.commissionPiasters[kind];
  }

  area(name: string): Village | undefined { return this.villages().find(item => villageKey(item.name) === villageKey(name)); }

  villageEnabled(name: string): boolean {
    const item = this.area(name);
    return !item ? this.demo : item.enabled && !this.pausedRegions().includes(item.area);
  }

  setRegion(area: string, enabled: boolean, reason: string): boolean {
    if (!this.auth.admin() || !reason.trim() || !this.regions().includes(area) || enabled === !this.pausedRegions().includes(area)) return false;
    this.regionOff.set(enabled ? this.pausedRegions().filter(item => item !== area) : [...this.pausedRegions(), area]);
    this.writeAudit('إدارة منطقة', area, reason, enabled ? 'تفعيل المنطقة' : 'إيقاف المنطقة');
    return true;
  }

  routeIssue(from: string, to: string): string {
    const start = this.area(from);
    const end = this.area(to);
    if (!start || !end) {
      if ((start && !this.villageEnabled(from)) || (end && !this.villageEnabled(to))) return 'إحدى القرى موقوفة حاليًا لاستقبال طلبات جديدة.';
      return '';
    }
    if (!this.villageEnabled(from) || !this.villageEnabled(to)) return 'إحدى القرى موقوفة حاليًا لاستقبال طلبات جديدة.';
    const rule = this.routes().find(item => item.from === start?.id && item.to === end?.id);
    if (rule?.enabled === false || (!rule && (start?.restricted || end?.restricted) && start?.id !== end?.id)) {
      return 'المسار بين القريتين غير متاح حاليًا. اختار مسارًا مفعّلًا.';
    }
    return '';
  }

  requestIssue(request: RequestData): string {
    if (!this.policy().enabled[request.kind]) return 'الخدمة موقوفة حاليًا للطلبات الجديدة.';
    if (request.kind === 'shopping' && request.budget > this.policy().purchaseMax) return 'ميزانية المشتريات تتجاوز الحد الأعلى الحالي.';
    return this.routeIssue(request.pickup.village, request.destination.village);
  }

  savePolicy(next: Policy, reason: string): boolean {
    if (!this.auth.admin() || !reason.trim()) return false;
    const amounts = [next.debtLimit, next.purchaseMax, next.purchaseVerificationLimit, next.freeDays, next.offerMinutes, next.directMinutes,
      next.transferMinutes, next.latenessMinutes, next.temporaryVillageMinutes, ...Object.values(next.commissionPiasters), ...Object.values(next.serviceMinutes)];
    if (amounts.some(amount => !Number.isSafeInteger(amount) || amount < 0 || amount > 100_000_000) || next.debtLimit < 1 ||
        next.purchaseMax < 1 || next.purchaseVerificationLimit > next.purchaseMax || next.offerMinutes < 1 || next.directMinutes < 1 ||
        Object.values(next.serviceMinutes).some(minutes => minutes < 1)) return false;
    const old = this.policy();
    const time = Date.now();
    const changes: string[] = [];
    for (const kind of SERVICE_OPTIONS) {
      if (old.commissionPiasters[kind] !== next.commissionPiasters[kind]) {
        changes.push(`عمولة ${SERVICES[kind].label}: ${old.commissionPiasters[kind]} ← ${next.commissionPiasters[kind]} قرش`);
      }
      if (old.serviceMinutes[kind] !== next.serviceMinutes[kind]) changes.push(`مدة ${SERVICES[kind].label}: ${old.serviceMinutes[kind]} ← ${next.serviceMinutes[kind]} دقيقة`);
      if (old.enabled[kind] !== next.enabled[kind]) changes.push(`${SERVICES[kind].label}: ${next.enabled[kind] ? 'تفعيل' : 'إيقاف'}`);
    }
    for (const [key, title] of POLICY_FIELDS) {
      if (old[key] !== next[key]) changes.push(`${title}: ${old[key]} ← ${next[key]}`);
    }
    if (!changes.length) return false;
    this.policies.set({ ...structuredClone(next), updatedAt: time, freeFrom: old.freeDays === next.freeDays ? old.freeFrom : time });
    this.writeAudit('تحديث إعدادات التشغيل', 'إعدادات المنصة', reason, changes.join(' · '));
    return true;
  }

  saveVillage(village: Village, reason: string): boolean {
    if (!this.auth.admin() || !reason.trim() || !village.name.trim() || !village.area.trim()) return false;
    const current = this.villages();
    if (current.some(item => item.id !== village.id && villageKey(item.name) === villageKey(village.name))) return false;
    const entry: Village = { ...village, name: village.name.trim(), area: village.area.trim() };
    const previous = current.find(item => item.id === entry.id);
    if (previous && (villageKey(previous.name) !== villageKey(entry.name) || JSON.stringify(previous) === JSON.stringify(entry))) return false;
    this.areas.set(previous ? current.map(item => item.id === entry.id ? entry : item) : [...current, entry]);
    this.writeAudit('إدارة قرية', entry.id, reason, [entry.name, previous ? previous.area + ' ← ' + entry.area : entry.area,
      entry.enabled ? 'مفعّلة' : 'موقوفة', entry.restricted ? 'بمسارات محددة' : 'ضمن التوافق القديم'].join(' · '));
    return true;
  }

  saveRoute(route: Corridor, reason: string): boolean {
    if (!this.auth.admin() || !reason.trim() || route.from === route.to) return false;
    const from = this.villages().find(item => item.id === route.from);
    const to = this.villages().find(item => item.id === route.to);
    if (!from || !to) return false;
    const current = this.routes();
    const existing = current.find(item => item.from === route.from && item.to === route.to);
    if (existing?.enabled === route.enabled) return false;
    this.corridors.set(existing ? current.map(item => item === existing ? route : item) : [...current, route]);
    this.writeAudit('إدارة مسار قرية', route.from + ' → ' + route.to, reason, from.name + ' إلى ' + to.name + ' · ' + (route.enabled ? 'مفعّل' : 'موقوف'));
    return true;
  }

  saveContent(content: PlatformContent, reason: string): boolean {
    if (!this.auth.admin() || !reason.trim() || !(content.minRating >= 1 && content.minRating <= 5)) return false;
    const versions = Object.keys(content) as (keyof PlatformContent)[];
    const old = this.content();
    const fields = versions.filter(key => old[key] !== content[key]);
    if (!fields.length || versions.some(key => typeof content[key] === 'string' && !String(content[key]).trim())) return false;
    this.articles.set(structuredClone(content));
    this.writeAudit('نشر محتوى معاينة', 'صفحة المساعدة وشارات الثقة', reason, fields.map(key => CONTENT_FIELDS[key]).join(' · '));
    return true;
  }
}

export const POLICY_FIELDS = [
  ['freeDays', 'الفترة المجانية (يوم)'], ['debtLimit', 'حد المديونية (قرش)'], ['purchaseVerificationLimit', 'حد التوثيق للمشتريات (جنيه)'],
  ['purchaseMax', 'السقف الأعلى للمشتريات (جنيه)'], ['offerMinutes', 'صلاحية العرض (دقيقة)'],
  ['directMinutes', 'انتظار السائق المفضل (دقيقة)'], ['transferMinutes', 'هامش الانتقال (دقيقة)'],
  ['latenessMinutes', 'سماح تأخر وصول السائق بعد الموعد (دقيقة)'], ['temporaryVillageMinutes', 'القرية المؤقتة (دقيقة، ٠ للإيقاف)'],
] as const;
export const CONTENT_FIELDS: Record<keyof PlatformContent, string> = {
  contact: 'التواصل', supportHours: 'ساعات الدعم', faq: 'الأسئلة الشائعة', policies: 'السياسات التجريبية',
  driverBadge: 'شارة الاعتماد', documentsBadge: 'شارة المستند', ratingBadge: 'شارة التقييم', minRating: 'أقل متوسط للشارة',
};

