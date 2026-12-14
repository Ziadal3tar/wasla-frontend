import { computed, inject, Injectable } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccountService } from './account.service';
import { DRIVERS, persist } from './demo';
import { Correction, DriverApplication, DriverProfile, DriverStatus, Settlement, Violation, villageKey } from './driver.model';
import { PlatformService, RURAL_FROM } from './platform.service';

const SAMPLE_PROFILES = Object.fromEntries(DRIVERS.map(driver => [driver.phone, {
  id: driver.id, phone: driver.phone, name: driver.name, village: driver.id === 'rural' ? RURAL_FROM : 'المعادي', vehicle: driver.vehicle,
  services: ['ride', 'parcel', 'shopping'], payments: ['cash', 'wallet'],
  status: 'approved', available: true, document: true,
} as DriverProfile]));
type DriverLedger = { settlements: Settlement[]; violations: Violation[]; corrections?: Correction[] };
const EMPTY: DriverLedger = { settlements: [], violations: [] };

@Injectable({ providedIn: 'root' })
export class DriverService {
  private readonly auth = inject(AccountService);
  private readonly platform = inject(PlatformService);
  private readonly profiles = persist<Record<string, DriverProfile>>('driver-profiles', SAMPLE_PROFILES);
  readonly demo = this.auth.demo;
  private readonly ledgers = persist<Record<string, DriverLedger>>('driver-administration', {});
  readonly current = computed<DriverProfile | undefined>(() => {
    if (this.auth.demo) return this.profiles.value()[this.auth.current()?.phone ?? ''];
    return this.auth.remote()?.driver ?? undefined;
  });
  readonly approved = computed(() => this.current()?.status === 'approved');
  readonly directory = computed(() => Object.values(this.profiles.value()).filter(profile => profile.status === 'approved')
    .map(profile => this.contact(profile.id)));
  readonly settlements = computed(() => this.ledger(this.current()?.id).settlements);
  readonly violations = computed(() => this.ledger(this.current()?.id).violations);
  readonly corrections = computed(() => this.ledger(this.current()?.id).corrections ?? []);
  readonly adminProfiles = computed(() => this.auth.admin() ? Object.values(this.profiles.value()) : []);
  readonly adminSettlements = computed(() => this.auth.admin() ? Object.values(this.ledgers.value()).flatMap(entry => entry.settlements) : []);
  readonly adminViolations = computed(() => this.auth.admin() ? Object.entries(this.ledgers.value()).flatMap(([driver, entry]) =>
    entry.violations.map(item => ({ ...item, driver }))) : []);

  constructor() {
    const saved = this.profiles.value();
    if (Object.keys(SAMPLE_PROFILES).some(phone => !saved[phone])) this.profiles.set({ ...SAMPLE_PROFILES, ...saved });
  }

  get(id: string): DriverProfile | undefined {
    if (!this.auth.demo && this.current()?.id === id) return this.current();
    return Object.values(this.profiles.value()).find(profile => profile.id === id);
  }

  contact(id: string) {
    const profile = this.get(id);
    const legacy = DRIVERS.find(driver => driver.id === id);
    return {
      id, name: profile?.name ?? legacy?.name ?? 'سائق وصلة', phone: profile?.phone ?? legacy?.phone ?? '',
      vehicle: profile?.vehicle ?? legacy?.vehicle ?? 'مركبة وصلة', rating: legacy?.rating ?? 'سائق جديد',
    };
  }

  private save(profile: DriverProfile): void {
    if (this.auth.demo) this.profiles.set({ ...this.profiles.value(), [profile.phone]: profile });
  }

  private application(input: DriverApplication): DriverApplication {
    const { name, village, vehicle, services, payments, document } = input;
    return { name: name.trim(), village: village.trim(), vehicle: vehicle.trim(), services: [...services], payments: [...payments], document };
  }

  saveApplication(input: DriverApplication): boolean {
    const account = this.auth.current();
    const old = this.current();
    const data = this.application(input);
    if (!account || !data.name || !data.village || !data.vehicle || !data.services.length || !data.payments.length ||
        !data.document || !this.platform.villageEnabled(data.village) ||
        (old && !['approved', 'needs-info', 'rejected'].includes(old.status))) return false;
    if (old?.status === 'approved') {
      if (old.changeRequest?.status === 'pending') return false;
      this.save({ ...old, changeRequest: { data, status: 'pending', time: Date.now() } });
    } else this.save({
      ...data, id: old?.id ?? account.phone, phone: account.phone, status: 'waiting', available: false,
    });
    return true;
  }

  adminReview(id: string, status: DriverStatus, reason: string): boolean {
    const profile = this.get(id);
    if (!this.auth.admin() || !profile || !reason.trim()) return false;
    const allowed: Record<DriverStatus, DriverStatus[]> = {
      waiting: ['reviewing', 'needs-info', 'approved', 'rejected'], reviewing: ['needs-info', 'approved', 'rejected'],
      'needs-info': [], rejected: [], approved: ['suspended'], suspended: ['approved'],
    };
    if (!allowed[profile.status].includes(status) || status === 'approved' && (!this.platform.villageEnabled(profile.village) ||
        this.ledger(profile.id).violations.some(item => item.kind === 'suspension' && !item.lifted))) return false;
    this.save({ ...profile, status, available: status === 'approved' && profile.available, reviewNote: reason.trim() });
    return true;
  }

  reviewChange(id: string, status: 'approved' | 'rejected' | 'needs-info', reason: string): boolean {
    const profile = this.get(id);
    const change = profile?.changeRequest;
    if (!profile || !change || change.status !== 'pending' || !this.auth.admin() || !reason.trim()) return false;
    if (status === 'approved' && !this.platform.villageEnabled(change.data.village)) return false;
    this.save({ ...profile, ...(status === 'approved' ? { ...change.data, temporary: undefined } : {}),
      changeRequest: { ...change, status, reason: reason.trim() } });
    return true;
  }

  async canOperate(): Promise<boolean> {
    return this.auth.demo ? this.approved() : this.auth.checkDriver();
  }

  async toggleAvailable(current?:boolean) {
    if (!await this.canOperate()) return;
    const profile = this.current();
    if (!this.demo) return this.auth.account('driver/availability',{available:!(current??profile?.available)});
    if (profile?.status === 'approved') this.save({ ...profile, available: !profile.available });
  }

  village(profile: DriverProfile, now = Date.now()): string {
    return profile.temporary && profile.temporary.expires > now ? profile.temporary.village : profile.village;
  }

  setTemporary(village?: string): boolean {
    if (!this.demo) return false;
    const profile = this.current();
    const minutes = this.platform.policy().temporaryVillageMinutes;
    if (profile?.status !== 'approved' || village && (!minutes || !this.platform.villageEnabled(village))) return false;
    this.save({ ...profile, temporary: village && villageKey(village) !== villageKey(profile.village)
      ? { village, expires: Date.now() + minutes * 60_000 } : undefined });
    return true;
  }

  private ledger(id?: string): DriverLedger { return this.ledgers.value()[id ?? ''] ?? EMPTY; }

  private saveLedger(id: string, ledger: DriverLedger): void {
    this.ledgers.set({ ...this.ledgers.value(), [id]: ledger });
  }

  paid(id: string): number {
    return this.ledger(id).settlements.filter(entry => entry.status === 'approved').reduce((total, entry) => total + entry.amount, 0);
  }

  requestSettlement(amount: number, debt: number, type: Settlement['type'], evidence: boolean): boolean {
    const profile = this.current();
    if (!profile || !['approved', 'suspended'].includes(profile.status) || !evidence || !Number.isSafeInteger(amount) || amount < 1 ||
        (type === 'full' ? amount !== debt : amount >= debt)) return false;
    const ledger = this.ledger(profile.id);
    if (ledger.settlements.some(entry => entry.status === 'pending')) return false;
    const entry: Settlement = {
      id: 'S-' + crypto.randomUUID().slice(0, 8).toUpperCase(), driver: profile.id, type, amount, evidence: 'demo-receipt', time: Date.now(), status: 'pending',
    };
    this.saveLedger(profile.id, { ...ledger, settlements: [entry, ...ledger.settlements] });
    return true;
  }

  viewCorrections(driver: string): Correction[] { return this.auth.admin() ? this.ledger(driver).corrections ?? [] : []; }

  correctionTotal(driver: string): number {
    return (this.ledger(driver).corrections ?? []).reduce((total, item) => total + item.amount, 0);
  }

  adminSettlement(id: string, approved: boolean, debt: number, reason: string): string {
    const entry = this.adminSettlements().find(item => item.id === id);
    if (!entry || !this.auth.admin() || !reason.trim()) return 'اختار تسوية واكتب سبب المراجعة.';
    if (entry.status !== 'pending') return 'تمت مراجعة التسوية بالفعل. مفيش خصم جديد.';
    if (approved && (!Number.isSafeInteger(entry.amount) || entry.amount < 1 || entry.amount > debt)) {
      return 'المبلغ أكبر من الدين المتبقي. ارفض الطلب مع توضيح السبب لتفادي رصيد دائن.';
    }
    const ledger = this.ledger(entry.driver);
    this.saveLedger(entry.driver, { ...ledger, settlements: ledger.settlements.map(item => item.id === id
      ? { ...item, status: approved ? 'approved' : 'rejected', reviewedAt: Date.now(), reason: reason.trim(),
        reviewedBy: 'مسؤول المنصة', balanceAfter: approved ? debt - entry.amount : debt } : item) });
    return '';
  }

  addCorrection(input: Omit<Correction, 'id' | 'actor' | 'time'>, debt: number): boolean {
    if (!this.auth.admin() || !this.get(input.driver) || !input.reason.trim() || !Number.isSafeInteger(input.amount) ||
        !input.amount || input.amount < -debt || Math.abs(input.amount) > 100_000_000) return false;
    const ledger = this.ledger(input.driver);
    this.saveLedger(input.driver, { ...ledger, corrections: [...(ledger.corrections ?? []),
      { ...input, id: crypto.randomUUID(), actor: 'مسؤول المنصة', time: Date.now() }] });
    return true;
  }

  addViolation(driver: string, kind: 'warning' | 'suspension', reason: string, ticket: string, order?: number): boolean {
    const owner = this.get(driver);
    if (!this.auth.admin() || !owner || !reason.trim()) return false;
    const ledger = this.ledger(driver);
    if (ledger.violations.some(item => item.ticket === ticket)) return false;
    this.saveLedger(driver, { ...ledger, violations: [
      { id: 'V-' + crypto.randomUUID().slice(0, 8), title: reason.trim(), time: Date.now(), order, kind, ticket }, ...ledger.violations,
    ] });
    if (kind === 'suspension') this.save({ ...owner, status: 'suspended', available: false, reviewNote: reason.trim() });
    return true;
  }

  appeal(id: string, text: string): boolean {
    const owner = this.current();
    if (!owner || !['approved','suspended'].includes(owner.status) || !text.trim()) return false;
    const ledger = this.ledger(owner.id);
    if (!ledger.violations.some(item => item.id === id && !item.appeal && !item.lifted)) return false;
    this.saveLedger(owner.id, { ...ledger, violations: ledger.violations.map(item => item.id === id
      ? { ...item, appeal: { text: text.trim(), time: Date.now(), state: 'pending' } } : item) });
    return true;
  }

  reviewAppeal(driver: string, id: string, accepted: boolean, reason: string): boolean {
    const owner = this.get(driver);
    if (!this.auth.admin() || !owner || !reason.trim()) return false;
    const ledger = this.ledger(owner.id);
    const violation = ledger.violations.find(item => item.id === id && item.appeal?.state === 'pending');
    if (!violation) return false;
    const next = ledger.violations.map(item => item === violation && item.appeal
      ? { ...item, lifted: accepted, appeal: { ...item.appeal, state: accepted ? 'accepted' as const : 'rejected' as const, reason: reason.trim() } } : item);
    this.saveLedger(owner.id, { ...ledger, violations: next });
    if (accepted && violation.kind === 'suspension' && owner.status === 'suspended' &&
        !next.some(item => item.kind === 'suspension' && !item.lifted)) {
      this.save({ ...owner, status: 'approved', reviewNote: 'اترفع إيقاف القيادة بعد قبول الاعتراض.' });
    }
    return true;
  }
}

export const driverRecordsOnly: CanActivateFn = () => {
  const status = inject(DriverService).current()?.status;
  return status === 'approved' || status === 'suspended' || inject(Router).createUrlTree(['/drive/join']);
};

export const driverOnly: CanActivateFn = (_, state) => {
  const router = inject(Router);
  if (!inject(AccountService).signedIn()) return router.createUrlTree(['/login'], { queryParams: { next: state.url } });
  const auth = inject(AccountService);
  const fallback = router.createUrlTree(['/drive/join']);
  return auth.demo ? inject(DriverService).approved() || fallback : auth.checkDriver().then(ok => ok || fallback);
};

