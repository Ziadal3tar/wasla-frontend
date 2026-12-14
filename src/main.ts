import { provideHttpClient } from '@angular/common/http';
import { inject, provideAppInitializer, isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideServiceWorker } from '@angular/service-worker';
import { provideRouter, Router, Routes, withInMemoryScrolling } from '@angular/router';
import { AccountService, customerOnly } from './app/account.service';
import { driverOnly, driverRecordsOnly } from './app/driver.service';
import { adminOnly } from './app/admin.guard';
import {loadOrders,loadCoverage,loadRepeat,loadAddresses} from './app/order-api';
import { App } from './app/app';
import { HomePage } from './app/home';

const authPage = () => import('./app/auth').then(module => module.AuthPage);
const customerPage = () => import('./app/customer').then(module => module.CustomerPage);
const driverHub = () => import('./app/driver-hub').then(module => module.DriverHub);
const driverRoutes: Routes = [
  { path: 'join', resolve:{coverage:loadCoverage}, canActivate: [customerOnly], loadComponent: () => import('./app/driver-join').then(module => module.DriverJoin), title: 'اشتغل سائق مع وصلة' },
  { path: 'orders/:id', canActivate: [driverOnly], loadComponent: () => import('./app/driver-order').then(module => module.DriverOrder), title: 'تفاصيل طلب السائق | وصلة' },
  { path: 'support', loadComponent: customerPage, canActivate: [driverRecordsOnly], data: { page: 'support', driver: true }, title: 'دعم السائق | وصلة' },
  ...[
    ['', 'home', 'لوحة السائق'], ['available', 'available', 'الطلبات المتاحة'], ['offers', 'offers', 'عروضي'],
    ['current', 'current', 'الطلب الجاري'], ['bookings', 'bookings', 'الحجوزات القادمة'],
    ['history', 'history', 'سجل الطلبات'], ['finance', 'finance', 'مالية السائق'],
    ['profile', 'profile', 'ملف السائق'], ['notifications', 'notifications', 'إشعارات السائق'], ['violations', 'violations', 'المخالفات والاعتراضات'],
  ].map(([path, page, title]) => ({
    path, pathMatch: 'full' as const, data: { page }, title: title + ' | وصلة',
    canActivate: [['finance','profile','violations','notifications'].includes(page) ? driverRecordsOnly : driverOnly], loadComponent: driverHub,
  })),
];
const adminIndex = () => import('./app/admin-index').then(module => module.AdminIndex);
const adminRecord = () => import('./app/admin-record').then(module => module.AdminRecord);
const adminControl = () => import('./app/admin-control').then(module => module.AdminControl);
const guest = () => {
  const auth = inject(AccountService);
  return auth.admin() ? inject(Router).parseUrl('/admin') : auth.signedIn() ? inject(Router).parseUrl('/account') : true;
};
const routes: Routes = [
  { path: 'admin-access', loadComponent: () => import('./app/admin-access').then(module => module.AdminAccess), title: 'دخول الإدارة | وصلة' },
  { path: 'help', loadComponent: () => import('./app/help').then(module => module.Help), title: 'المساعدة والسياسات | وصلة' },
  { path: 'admin/accounts', canActivate: [() => {
    const auth = inject(AccountService);
    return auth.remote()?.permissions?.operations || inject(Router).parseUrl(auth.admin()?'/admin':'/admin-access');
  }], loadComponent: () => import('./app/reviews').then(m => m.Reviews) },
  { path: 'admin', canActivateChild: [adminOnly], children: [
    {path:'identity',data:{mode:'identity'},loadComponent:()=>import('./app/identity').then(m=>m.IdentityReview)},
    ...['accounts','orders','finance','settlements','tickets','appeals'].map(mode => ({
      path: mode + '/results/:board', data: { mode }, title: 'نتائج المراجعة | إدارة وصلة',
      loadComponent: mode==='accounts' ? () => import('./app/reviews').then(m=>m.Reviews) : () => import('./app/dashboard').then(m=>m.BoardList),
    })),
    ...['orders','users','drivers','finance','settlements','tickets','appeals'].map(mode => ({
      path: mode + '/:id', resolve: mode==='orders'?{records:loadOrders}:{}, loadComponent: adminRecord, data: { mode }, title: 'مراجعة سجل | إدارة وصلة',
    })),
    ...['areas','settings','content'].map(mode => ({
      path: mode, resolve:{coverage:loadCoverage}, loadComponent: adminControl, data: { mode }, title: 'إدارة وصلة',
    })),
    ...['orders','users','drivers','finance','settlements','tickets','appeals','audit','home'].map(mode => ({
      path: mode === 'home' ? '' : mode, pathMatch: 'full' as const, resolve:mode==='orders'?{records:loadOrders}:{}, loadComponent: adminIndex, data: { mode }, title: 'إدارة وصلة',
    })),
  ] },
  { path:'shared',loadComponent:()=>import('./app/sharing').then(m=>m.VisitorPage),title:'متابعة طلب | وصلة' },
  { path: 'demo', canActivate: [() => isDevMode() && !inject(AccountService).remote() || inject(Router).parseUrl('/')], loadComponent: () => import('./app/demo-personas').then(module => module.DemoPersonas), title: 'سيناريو المعاينة | وصلة' },
  { path: 'drive', children: driverRoutes },
  { path: '', pathMatch: 'full', resolve:{coverage:loadCoverage}, component: HomePage, title: 'الرئيسية | وصلة' },
  { path: 'login', canActivate: [guest], loadComponent: authPage, data: { mode: 'login' }, title: 'تسجيل الدخول | وصلة' },
  { path: 'register', canActivate: [() => inject(AccountService).portfolio()?inject(Router).parseUrl('/login'):true,guest], loadComponent: authPage, data: { mode: 'register' }, title: 'إنشاء حساب | وصلة' },
  { path: 'recover', canActivate: [() => inject(AccountService).portfolio()?inject(Router).parseUrl('/login'):true,guest], loadComponent: authPage, data: { mode: 'recover' }, title: 'استعادة الحساب | وصلة' },
  { path: 'request/:kind', resolve:{coverage:loadCoverage,addresses:loadAddresses,repeat:loadRepeat}, loadComponent: () => import('./app/request').then(module => module.RequestPage), title: 'طلب جديد | وصلة' },
  { path: 'orders', resolve:{records:loadOrders}, pathMatch: 'full', canActivate: [customerOnly], loadComponent: () => import('./app/orders').then(module => module.OrdersPage), title: 'طلباتي | وصلة' },
  { path: 'orders/:id', resolve:{records:loadOrders}, canActivate: [customerOnly], loadComponent: () => import('./app/order-detail').then(module => module.OrderDetail), title: 'تفاصيل الطلب | وصلة' },
  { path: 'violations', loadComponent: customerPage, canActivate: [customerOnly], data: { page: 'violations' }, title: 'قرارات الحساب | وصلة' },
  { path: 'account', loadComponent: customerPage, canActivate: [customerOnly], data: { page: 'account' }, title: 'حسابي | وصلة' },
  { path: 'addresses', resolve:{coverage:loadCoverage,addresses:loadAddresses}, loadComponent: customerPage, canActivate: [customerOnly], data: { page: 'addresses' }, title: 'العناوين | وصلة' },
  { path: 'favorites', loadComponent: customerPage, canActivate: [customerOnly], data: { page: 'favorites' }, title: 'السواقين المفضلين | وصلة' },
  { path: 'notifications', loadComponent: customerPage, canActivate: [customerOnly], data: { page: 'notifications' }, title: 'الإشعارات | وصلة' },
  { path: 'verification', resolve:{coverage:loadCoverage}, loadComponent: customerPage, canActivate: [customerOnly], data: { page: 'verification' }, title: 'التوثيق | وصلة' },
  { path: 'support', loadComponent: customerPage, canActivate: [customerOnly], data: { page: 'support' }, title: 'الدعم والشكاوى | وصلة' },
  { path: '**', redirectTo: '' },
];

bootstrapApplication(App, {
  providers: [provideHttpClient(), provideAppInitializer(() => inject(AccountService).init()), provideRouter(routes, withInMemoryScrolling({
    anchorScrolling: 'enabled',
    scrollPositionRestoration: 'enabled',
  })), provideServiceWorker('wasla-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerImmediately' })],
}).catch(console.error);

