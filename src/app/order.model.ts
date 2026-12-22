import { LucideCarFront, LucidePackage, LucideShoppingBag } from '@lucide/angular';
export const SERVICES = {
  ride: { label: 'مشوار', description: 'سواق يوصّلك لوجهتك.', icon: LucideCarFront,
    pickupLabel: 'مكان الانطلاق', destinationLabel: 'الوجهة' },
  parcel: { label: 'توصيل طرد', description: 'ابعث طرد لحد باب المستلِم.', icon: LucidePackage,
    pickupLabel: 'مكان استلام الطرد', destinationLabel: 'مكان تسليم الطرد' },
  shopping: { label: 'شراء وتوصيل', description: 'حدّد مشترياتك ونوصّلها لك.', icon: LucideShoppingBag,
    pickupLabel: 'قرية بدء الشراء', destinationLabel: 'مكان توصيل المشتريات' },
} as const;
export const SERVICE_OPTIONS = ['ride', 'parcel', 'shopping'] as const;
export type ServiceKind = keyof typeof SERVICES;
export type DriverId = string;
export type Address = { zoneId?:string; dispatchVillage?:string; villageId?:string; street?:string; notes?:string; area?:string; village: string; landmark: string };
export type Product = { name: string; quantity: number };
export type RequestData = {
  kind: ServiceKind;
  pickup: Address;
  destination: Address;
  timing: 'now' | 'scheduled';
  scheduledAt: string;
  proposedPrice: number;
  payment: 'cash' | 'wallet';
  forOther: boolean;
  otherName: string;
  otherPhone: string;
  passengers: number;
  luggage: string;
  parcelDescription: string;
  recipientName: string;
  recipientPhone: string;
  payer: 'sender' | 'recipient';
  products: Product[];
  budget: number;
  shop: string;
  alternatives: 'ask' | 'skip';
  favorite: string;
  directToFavorite?: boolean;
  funding?: 'driver' | 'customer';
};
export type Offer = { submittedAt?: number; id: string; driver: DriverId; price: number; eta: number; expires: number; source?: 'driver' };
export type Adjustment = {
  type: 'replacement' | 'increase';
  text: string;
  extra: number;
  decision: 'pending' | 'accepted' | 'rejected';
  id?: string;
  productIndex?: number;
  replacement?: string;
};
export type Message = { from: 'customer' | 'driver'; text: string; time: number };

export type OrderEvent = { time: number; actor: 'customer' | 'driver' | 'admin'; text: string };

export type Execution={
  safetyHold?:boolean;
 version:number; phase:'assigned'|'arrived'|'started'|'collected'|'purchased'|'review'|'completed'|'cancelled';
 due:boolean; lateCancellationAllowed:boolean;lateCancellation?:boolean;
 releasedAt:string|null;accruedPiasters:number|null;
 arrivedAt?:string;arrivalDisputed?:boolean;arrivalReviewed?:boolean;
 proposal?:{version:number;lines:Product[];limitPiasters:number;decision:'pending'|'approved'|'rejected'|'withdrawn'};
 receipt?:{lines:Product[];costPiasters:number;proposalVersion:number|null};
 custody?:'driver'|'declaredDelivered'|'transferred';holder?:string;followUp?:'completion'|'handover'|'resolved';
 history:{actor:'driver'|'admin'|'customer';version:number;at:string;phase:string;command:{action:string;reason?:string;reference?:string;holder?:string;limitPiasters?:number;proposalVersion?:number;lines?:Product[];costPiasters?:number}}[];
};
export const PHASES={assigned:'تم اختيار السائق',arrived:'السائق أعلن الوصول',started:'المشوار بدأ',collected:'الطرد بحوزة السائق',purchased:'تم تسجيل الشراء',review:'تعذّر التسليم · مراجعة العهدة',completed:'السائق أعلن الإتمام',cancelled:'ملغي'};
export type Order = {
  cancelledBeforeAssignmentAt?: string;
  execution?:Execution;
  invitation?:{state:'waiting'|'declined'|'offered'|'timeout'|'offerExpired'|'published';name:string;replyUntil:string;offerUntil?:string};
  confirmation?:{offerId:string;pricePiasters:number;confirmedAt:string;arrivalAt:string;driver:string;vehicle:string;phone:string;walletPhone?:string};
  id: number;
  customer: string;
  request: RequestData;
  created: number;
  offers: Offer[];
  accepted?: Offer;
  stage: number;
  cancelled?: boolean;
  scheduleStarted?: boolean;
  startedAt?: number;
  direct?: { driver: string; expires: number; declined?: boolean; released?: boolean };
  commissionPiasters?: number;
  serviceMinutes?: number;
  transferMinutes?: number;
  latenessMinutes?: number;
  events?: OrderEvent[];
  commissionPostedAt?: number;
  receipt?: 'demo-receipt';
  adjustments?: Adjustment[];
  purchasedProducts?: Product[];
  actualPurchases?: number;
  rating?: number;
  messages: Message[];
};
export const STEPS = {
  ride: ['تم تأكيد السواق', 'السواق في الطريق للانطلاق', 'المشوار بدأ', 'وصلت لوجهتك'],
  parcel: ['تم تأكيد السواق', 'السواق في الطريق للاستلام', 'السواق استلم الطرد', 'الطرد في الطريق للتسليم', 'تم تسليم الطرد'],
  shopping: ['تم تأكيد السواق', 'السواق بيجهّز المشتريات', 'السواق اشترى المنتجات', 'المشتريات في الطريق للتسليم', 'تم تسليم المشتريات'],
} as const;
export const LINKED_RIDE_STEPS = ['تم تأكيد السواق', 'السواق وصل للعميل', 'المشوار بدأ', 'وصلت لوجهتك'] as const;
const LINKED_PARCEL_STEPS = ['تم تأكيد السواق', 'السواق وصل لمكان الاستلام', 'السواق استلم الطرد', 'الطرد في الطريق للتسليم', 'تم تسليم الطرد'] as const;
export function trackingSteps(order: Order): readonly string[] {
  if (order.accepted?.source === 'driver') {
    if (order.request.kind === 'ride') return LINKED_RIDE_STEPS;
    if (order.request.kind === 'parcel') return LINKED_PARCEL_STEPS;
  }
  return STEPS[order.request.kind];
}
export const PAYMENT_LABELS = { cash: 'نقدًا', wallet: 'محفظة إلكترونية' } as const;

export const addressText = (address: Address) => [address.village, address.street, address.landmark, address.area, address.notes].filter(Boolean).join(' · ');
export const completed = (order: Order) => order.execution?.phase==='completed'||order.stage === STEPS[order.request.kind].length - 1;
export const upcoming = (order: Order, now = Date.now()) =>
  !order.scheduleStarted && order.request.timing === 'scheduled' && new Date(order.request.scheduledAt).getTime() > now;
export const canCancel = (order: Order) => !order.cancelled && !completed(order) && order.stage < 2;
export const validOffer = (offer: Offer, now = Date.now()) => offer.expires > now;

export const pendingAdjustment = (order: Order) => order.adjustments?.find(change => change.decision === 'pending');

export function orderStatus(order: Order, now = Date.now()) {
  if(order.invitation && order.invitation.state!=='published'){
    const state=order.invitation.state;
    return {label:'طلب مباشر',tone:'waiting',next:state==='waiting'?'بانتظار رد السائق المفضل.':state==='offered'?'راجع عرض السائق المفضل.':'تقدر تعرض الطلب على باقي السائقين من التفاصيل.'};
  }
  if(order.execution && order.execution.phase!=='assigned'){
    const s=order.execution;
    return {label:PHASES[s.phase],tone:s.phase==='completed'?'completed':s.phase==='cancelled'?'neutral':'delivering',next:s.arrivalDisputed?'اعتراض الوصول قيد المراجعة.':s.proposal?.decision==='pending'&&!s.releasedAt?'راجع تعديل المشتريات.':'راجع سجل التنفيذ في تفاصيل الطلب.'};
  }
  if (order.confirmation) return {label:order.request.timing==='scheduled'?'حجز مؤكد':'تم اختيار السائق',tone:'completed',next:'راجع السعر المتفق عليه وبيانات السائق في تفاصيل الطلب.'};
  if (order.cancelled) return { label: 'ملغي', tone: 'neutral', next: 'تقدر تبدأ طلب جديد أو تراجع الدعم.' };
  if (completed(order)) return { label: 'مكتمل', tone: 'completed', next: 'راجع الفاتورة أو قيّم التجربة.' };
  if (order.accepted) {
    const steps = trackingSteps(order);
    return {
      label: steps[order.stage],
      tone: 'delivering',
      next: upcoming(order, now) ? 'تابع الطلب قرب ميعاد الحجز.' :
        order.request.kind === 'shopping' && pendingAdjustment(order)
          ? 'راجع تعديل المشتريات المطلوب.' : 'الخطوة المتوقعة: ' + steps[order.stage + 1] + '.',
    };
  }
  if (order.offers.some(offer => validOffer(offer, now))) {
    return { label: 'وصل عرض جديد', tone: 'offer', next: 'راجع السعر ووقت الوصول والصلاحية، واختار عرض واحد.' };
  }
  if (order.direct && !order.direct.released) {
    const waiting = !order.direct.declined && order.direct.expires > now;
    return { label: waiting ? 'بانتظار رد السواق المفضل' : 'انتهى انتظار السواق المفضل',
      tone: waiting ? 'waiting' : 'neutral', next: waiting ? 'الطلب ظاهر للسواق المفضل بس.' : 'تقدر تنشر الطلب لباقي السواقين المؤهلين.' };
  }
  return order.offers.length
    ? { label: 'العروض انتهت', tone: 'neutral', next: 'تابع العروض الجديدة أو جرّب سيناريو المعاينة.' }
    : { label: 'بانتظار العروض', tone: 'waiting', next: 'تابع هنا لما يوصلك عرض من سواق.' };
}

export function emptyRequest(kind: ServiceKind): RequestData {
  return {
    kind, pickup: { village: '', landmark: '' }, destination: { village: '', landmark: '' },
    timing: 'now', scheduledAt: '', proposedPrice: 0, payment: 'cash', forOther: false, otherName: '',
    otherPhone: '', passengers: 1, luggage: '', parcelDescription: '', recipientName: '', recipientPhone: '',
    payer: 'sender', products: [{ name: '', quantity: 1 }], budget: 0, shop: '', alternatives: 'ask', favorite: '',
  };
}

