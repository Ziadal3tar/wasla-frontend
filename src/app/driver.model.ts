import { asPiasters, DEMO } from './demo';
import { completed, Offer, Order, RequestData, ServiceKind, upcoming } from './order.model';

export type Payment = RequestData['payment'];
export type DriverStatus = 'waiting' | 'reviewing' | 'needs-info' | 'approved' | 'rejected' | 'suspended';
export type DriverApplication = {
  name: string; village: string; vehicle: string; services: ServiceKind[]; payments: Payment[]; walletPhone?:string; document: boolean;
};
export type DriverProfile = DriverApplication & {
  id: string; phone: string; status: DriverStatus; available: boolean;
  temporary?: { village: string; expires: number };
  reviewNote?: string;
  changeRequest?: { data: DriverApplication; status: 'pending' | 'approved' | 'needs-info' | 'rejected'; reason?: string; time: number };
};
export const DRIVER_STATES: Record<DriverStatus, { label: string; next: string }> = {
  waiting: { label: 'في انتظار المراجعة', next: 'طلبك اتسجّل. تابع هنا لما المراجعة تبدأ.' },
  reviewing: { label: 'تحت المراجعة', next: 'بياناتك قيد المراجعة. هتلاقي القرار هنا.' },
  'needs-info': { label: 'مطلوب استكمال بيانات', next: 'راجع ملاحظة المراجعة، عدّل البيانات وابعت الطلب تاني.' },
  approved: { label: 'معتمد', next: 'تقدر تدخل وضع السائق وتحدد وقت توافرك.' },
  rejected: { label: 'مرفوض', next: 'راجع سبب الرفض قبل تعديل البيانات وإعادة التقديم.' },
  suspended: { label: 'القيادة موقوفة', next: 'تقدر تدخل وضع العميل أو تتواصل مع الدعم بخصوص الإيقاف.' },
};
export type Settlement = {
  id: string; driver: string; type: 'partial' | 'full'; amount: number;
  evidence: 'demo-receipt'; time: number; status: 'pending' | 'approved' | 'rejected'; reviewedAt?: number; reason?: string; reviewedBy?: string; balanceAfter?: number;
};
export type Violation = {
  id: string; title: string; time: number; order?: number; ticket?: string;
  kind?: 'warning' | 'suspension'; lifted?: boolean;
  appeal?: { text: string; time: number; state: 'pending' | 'accepted' | 'rejected'; reason?: string };
};
export type Correction = {
  id: string; original: string; order?: number; driver: string; amount: number; time: number; reason: string; actor: string;
};
export type DriverOpportunity = {
  id: number; kind: ServiceKind; pickup: string; destination: string; timing: RequestData['timing'];
  scheduledAt: string; payment: Payment; price: number; work: string; direct: boolean;
  directUntil?: number; ownOffer?: Offer; outcome?: 'selected' | 'closed' | 'expired' | 'waiting';
};
export const DRIVER_ACTIONS: Record<ServiceKind, string[]> = {
  ride: ['سجّل الوصول للعميل', 'ابدأ المشوار', 'أنهِ المشوار'],
  parcel: ['سجّل الوصول لمكان الاستلام', 'سجّل استلام الطرد', 'ابدأ التوصيل', 'أكّد تسليم الطرد'],
  shopping: ['ابدأ تجهيز المشتريات', 'سجّل الشراء والفاتورة', 'ابدأ توصيل المشتريات', 'أكّد تسليم المشتريات'],
};

export const liveAssignment = (order: Order, id: string) =>
  order.accepted?.source === 'driver' && order.accepted.driver === id && !order.cancelled && !completed(order);

export function villageKey(value: string): string {
  return value.normalize('NFKC').trim().replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').toLocaleLowerCase('ar');
}

export function workWindow(order: Order, now: number): [number, number] {
  const margin = order.transferMinutes ?? DEMO.transferMinutes;
  const duration = ((order.serviceMinutes ?? DEMO.serviceMinutes[order.request.kind]) + margin) * 60_000;
  if (order.request.timing === 'scheduled' && !order.scheduleStarted && (!order.startedAt || upcoming(order, now))) {
    const start = Date.parse(order.request.scheduledAt);
    return [start, start + duration];
  }
  const start = order.startedAt ?? now;
  return [start, Math.max(start + duration, now + (order.accepted ? margin * 60_000 : 0))];
}

export function overlaps(left: [number, number], right: [number, number]): boolean {
  return left[0] < right[1] && right[0] < left[1];
}

export const purchaseLimit = (order: Order) => asPiasters(order.request.budget) +
  (order.adjustments ?? []).reduce((extra, item) => extra + (item.type === 'increase' && item.decision === 'accepted' ? asPiasters(item.extra) : 0), 0);

