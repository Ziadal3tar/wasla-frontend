import { DestroyRef, inject, signal, isDevMode } from '@angular/core';

export const DEMO = {
  purchaseVerificationLimit: 500,
  offerMinutes: 15,
  directMinutes: 20,
  serviceMinutes: { ride: 30, parcel: 40, shopping: 60 },
  transferMinutes: 15,
  temporaryVillageMinutes: 90,
  debtLimit: 6000,
  commissionPiasters: { ride: 2000, parcel: 1500, shopping: 2500 },
  demoIncrease: 25,

} as const;

export const DEMO_CUSTOMER = '01000000000';
export const DEMO_DRIVER = '01000000011';
export const asPiasters = (value: number) => Math.round(value * 100);
export const piasters = (value: number) => money(value / 100);

export const DRIVERS = [
  { id: 'ahmed', name: 'أحمد حسن', phone: '01000000011', rating: '٤٫٩', vehicle: 'سيارة رمادي · و ص ١٢٣' },
  { id: 'mona', name: 'منى عادل', phone: '01000000012', rating: '٤٫٨', vehicle: 'سيارة بيضاء · و ص ٤٥٦' },
  { id: 'omar', name: 'عمر سامي', phone: '01000000013', rating: '٤٫٧', vehicle: 'سكوتر أزرق · و ص ٧٨٩' },
  { id: 'rural', name: 'سلمى جابر', phone: '01000000014', rating: '٤٫٨', vehicle: 'سيارة بيضاء · ر ص ٢٤٦' },
] as const;

export const demoRole = isDevMode() ? sessionStorage.getItem('wasla.preview') : null;
const prefix = demoRole ? 'wasla.' : 'wasla.sandbox.';

export function readLocal<T>(key: string, fallback: T): T {
  if (!demoRole) return fallback;
  try {
    const value = localStorage.getItem(prefix + key);
    return value ? JSON.parse(value) as T : fallback;
  } catch { return fallback; }
}

export function persist<T>(key: string, fallback: T) {
  const state = signal(readLocal(key, fallback));
  const sync = (event: StorageEvent) => {
    if (event.key === prefix + key || event.key === null) state.set(readLocal(key, fallback));
  };
  window.addEventListener('storage', sync);
  inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', sync));
  return {
    value: state.asReadonly(),
    set(value: T) {
      if (demoRole) localStorage.setItem(prefix + key, JSON.stringify(value));
      state.set(value);
    },
  };
}

export const number = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
export const money = (value: number) => number.format(value) + ' جنيه';
const date = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone:'Africa/Cairo' });
export const dateTime = (value: number | string) => typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? value.replace('T',' ') : date.format(new Date(value));
export const phoneNumber = (value: string) => value.trim().replace(/[٠-٩۰-۹]/g, digit =>
  String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x6f0 ? 0x6f0 : 0x660)),
).replace(/[\s-]/g, '').replace(/^(?:\+20|0020|20)(?=1\d{9}$)/,'0');
export const isPhone = (value: string) => /^01[0125][0-9]{8}$/.test(phoneNumber(value));

