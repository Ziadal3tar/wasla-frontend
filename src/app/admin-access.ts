import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'wasla-admin-access',
  imports: [RouterLink],
  template: `
    <div class="container flow-page">
      <section class="empty-state">
        <h1 tabindex="-1">لوحة الإدارة مخصّصة لمسؤول المنصة</h1>
        <p>ادخل برقم حساب الإدارة وكلمة المرور.</p>
        <a class="button primary" routerLink="/login">تسجيل الدخول</a>
        <a class="text-link" routerLink="/">الرجوع للرئيسية</a>
      </section>
    </div>
  `,
})
export class AdminAccess {}

