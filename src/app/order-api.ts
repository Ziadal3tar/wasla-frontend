import { inject } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';
import { AccountService, message } from './account.service';
import { emptyRequest, Order, RequestData } from './order.model';
import { CustomerService } from './customer.service';
import { PlatformService } from './platform.service';

export type Submission = { key: string; body: ReturnType<typeof payload> };
export function payload(d: RequestData, platform: PlatformService) {
  const address = (point: RequestData['pickup']) => {
    const v = platform.area(point.village);
    return {
      villageId: v?.id,
      village: v?.name ?? point.village.trim(),
      zoneId: !v && point===d.pickup ? point.zoneId : undefined,
      landmark: point.landmark,
      street: point.street?.trim() || undefined,
      notes: point.notes?.trim() || undefined,
    };
  };
  const common = {
    kind: d.kind,
    favoriteId: d.favorite || undefined,
    pickup: address(d.pickup),
    destination: address(d.destination),
    pricePiasters: Math.round(d.proposedPrice * 100),
    scheduledAt: d.timing === 'scheduled' ? d.scheduledAt : null,
    other: d.forOther ? { name: d.otherName, phone: d.otherPhone } : null,
    payment: d.payment,
  };
  switch (d.kind) {
    case 'ride':
      return { ...common, passengers: d.passengers, luggage: d.luggage };
    case 'parcel':
      return {
        ...common,
        parcelDescription: d.parcelDescription,
        recipientName: d.recipientName,
        recipientPhone: d.recipientPhone,
        payer: d.payer,
      };
    case 'shopping':
      return {
        ...common,
        products: structuredClone(d.products),
        budgetPiasters: Math.round(d.budget * 100),
        shop: d.shop,
        alternatives: d.alternatives,
        funding: d.funding ?? 'driver',
      };
  }
}
export type Stored = Pick<
  Order,
  | 'cancelledBeforeAssignmentAt'
  | 'id'
  | 'customer'
  | 'created'
  | 'commissionPiasters'
  | 'invitation'
  | 'confirmation'
  | 'execution'
  | 'latenessMinutes'
> & {
  request: Omit<Partial<RequestData>, 'scheduledAt'> &
    Pick<RequestData, 'kind'> & {
      pricePiasters: number;
      budgetPiasters: number | null;
      scheduledAt: string | null;
      other: { name: string; phone: string } | null;
    };
};
export function display(row: Stored): Order {
  const { other, scheduledAt, pricePiasters, budgetPiasters, ...fields } = row.request;
  return {
    ...row,
    stage: -1,
    cancelled: !!row.cancelledBeforeAssignmentAt || row.execution?.phase === 'cancelled',
    offers: [],
    messages: [],
    request: {
      ...emptyRequest(fields.kind),
      ...fields,
      timing: scheduledAt ? 'scheduled' : 'now',
      scheduledAt: scheduledAt ?? '',
      proposedPrice: pricePiasters / 100,
      budget: (budgetPiasters ?? 0) / 100,
      forOther: !!other,
      otherName: other?.name ?? '',
      otherPhone: other?.phone ?? '',
    },
  };
}
export async function listOrders(auth: AccountService, number = '',before?:number) {
  const path = auth.admin()
    ? 'admin/orders' + (number ? '?number=' + encodeURIComponent(number) : '')
    : 'orders';
  return (await auth.call<Stored[]>(path+(before?'?before='+before:''))).map(display);
}
export type Records = { rows: Order[]; error?: string };
export async function loadOrders(route: ActivatedRouteSnapshot): Promise<Records | null> {
  const auth = inject(AccountService);
  if (auth.demo) return null;
  const id = route.paramMap.get('id');
  try {
    const rows = id
      ? [display(await auth.call<Stored>('orders/' + encodeURIComponent(id)))]
      : await listOrders(auth);
    return { rows };
  } catch (e) {
    return { rows: [], error: message(e) };
  }
}
export function loadCoverage() {
  return inject(PlatformService).refresh();
}

export function loadAddresses() {
  return inject(CustomerService).loadAddresses();
}

export type RepeatSource = {
  id: number;
  request: Pick<RequestData, 'pickup' | 'destination' | 'payment'> & {
    other: { name: string; phone: string } | null;
  } & (
      | ({ kind: 'ride' } & Pick<RequestData, 'passengers' | 'luggage'>)
      | ({ kind: 'parcel' } & Pick<
          RequestData,
          'parcelDescription' | 'recipientName' | 'recipientPhone' | 'payer'
        >)
      | ({ kind: 'shopping' } & Pick<RequestData, 'products' | 'shop' | 'alternatives' | 'funding'>)
    );
  pricePiasters: number;
  agreedPiasters: number | null;
  budgetPiasters: number | null;
  scheduled: boolean;
};
export async function loadRepeat(route: ActivatedRouteSnapshot) {
  const auth = inject(AccountService),
    id = route.queryParamMap.get('repeat');
  if (auth.demo || id === null) return null;
  try {
    if (!auth.current() || !/^\d+$/.test(id))
      return { error: 'ادخل بحساب صاحب الطلب وافتح الطلب من طلباتي.' };
    const source = await auth.call<RepeatSource>('orders/' + id + '/repeat');
    if (source.request.kind !== route.paramMap.get('kind'))
      return { error: 'نوع الخدمة مختلف عن الطلب السابق.' };
    return { source };
  } catch (e) {
    return { error: message(e) };
  }
}
export function copyRequest(source: RepeatSource): RequestData {
  const d = source.request;
  const data = emptyRequest(d.kind);
  data.pickup = { ...d.pickup, dispatchVillage: undefined };
  data.destination = { ...d.destination };
  data.proposedPrice = source.pricePiasters / 100;
  data.payment = d.payment;
  data.timing = source.scheduled ? 'scheduled' : 'now';
  if (d.other) {
    data.forOther = true;
    data.otherName = d.other.name;
    data.otherPhone = d.other.phone;
  }
  if (d.kind === 'ride') {
    data.passengers = d.passengers;
    data.luggage = d.luggage;
  }
  if (d.kind === 'parcel') {
    data.parcelDescription = d.parcelDescription;
    data.recipientName = d.recipientName;
    data.recipientPhone = d.recipientPhone;
    data.payer = d.payer;
  }
  if (d.kind === 'shopping') {
    data.products = d.products.map(({ name, quantity }) => ({ name, quantity }));
    data.budget = (source.budgetPiasters ?? 0) / 100;
    data.shop = d.shop;
    data.alternatives = d.alternatives;
    data.funding = d.funding;
  }
  return data;
}
