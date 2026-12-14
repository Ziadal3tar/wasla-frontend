import { Component, inject } from '@angular/core';

import { AccountService } from './account.service';

@Component({
  selector: 'wasla-demo-personas',
  template: `
    <div class="container flow-page">
      <header class="flow-heading"><h1 tabindex="-1">سيناريو المعاينة</h1>
        <p>بدّل بين العميل والسائق ومسؤول المنصة. نفس الطلبات والقرارات محفوظة في المتصفح.</p></header>
      <div class="driver-grid">
        <section class="panel flow-stack">
          <span class="flow-kicker">وضع العميل</span><h2>عميل وصلة</h2>
          <p>ابدأ طلبًا، وراجع العرض أو قرار الدعم من حسابك.</p>
          <div><button class="button primary" type="button" (click)="select('customer')">ادخل كشخصية العميل</button></div>
        </section>
        <section class="panel flow-stack">
          <span class="flow-kicker">وضع السائق</span><h2>أحمد حسن</h2>
          <p>سائق معتمد في المعادي، ويقدم الخدمات الثلاث.</p>
          <div><button class="button primary" type="button" (click)="select('driver')">ادخل كشخصية السائق</button></div>
        </section>
        <section class="panel flow-stack">
          <span class="flow-kicker">وضع الإدارة</span><h2>مسؤول المنصة</h2>
          <p>راجع الطلبات والتسويات والشكاوى واتّخذ القرارات من لوحة الإدارة.</p>
          <div><button class="button primary" type="button" (click)="select('admin')">ادخل كشخصية مسؤول المنصة</button></div>
        </section>
      </div>
      <section class="panel flow-stack simulation demo-hint">
        <h2>رحلة بين قريتين</h2>
        <p>ابدأ مشوارًا من كفر النور بجوار الوحدة الصحية إلى العزبة الجديدة أمام الجمعية الزراعية. السائقة المعتمدة في كفر النور هي سلمى جابر.</p>
        <div class="action-row">
          <button class="button secondary" type="button" (click)="select('rural-customer')">افتح نموذج مشوار القريتين</button>
          <button class="button secondary" type="button" (click)="select('rural-driver')">ادخل كشخصية سائقة القرية</button>
        </div>
      </section>
      <p class="feedback demo-hint">المعاينة محلية. استخدم بيانات وهمية وبدّل الشخصية من نفس التبويب بعد كل خطوة.</p>
    </div>
  `,
})
export class DemoPersonas {
  private readonly auth = inject(AccountService);


  protected select(role: 'admin' | 'customer' | 'driver' | 'rural-customer' | 'rural-driver'): void {
    this.auth.preview(role);
  }
}

