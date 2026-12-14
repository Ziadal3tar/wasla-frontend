import { Component, inject, signal, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountService, message } from './account.service';

export type Badges = {
  experience: number | null;
  verified: boolean;
  excellent: { minimum: number; required: number } | null;
};
@Component({
  selector: 'wasla-badges',
  template: `
    @let b = badges();
    @if (b.experience) {
      <span class="driver-tag">خبرة · أتمّ {{ b.experience }} خدمة على الأقل</span>
    }
    @if (b.excellent; as rule) {
      <span class="driver-tag"
        >تقييم مرتفع · {{ rule.minimum }} من ٥ على الأقل من {{ rule.required }} عملاء مختلفين أو أكثر</span
      >
    }
    @if (b.verified) {
      <span class="driver-tag">موثّق الهوية · مستند ساري راجعته الإدارة</span>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        gap: 0.35rem;
        flex-wrap: wrap;
      }
      .driver-tag {
        white-space: normal;
        line-height: 1.6;
      }
    `,
  ],
})
export class BadgeList {
  badges = input.required<Badges>();
}

type Policy = {
  version: number;
  services: number;
  reviewers: number;
  minimum: number;
  identity: boolean;
  minutes: number;
};
@Component({
  selector: 'wasla-trust-settings',
  imports: [FormsModule],
  template: ` @if (data(); as rules) {
      <form class="panel flow-stack" (ngSubmit)="save(rules)" ngNativeValidate>
        <h2>مشاركة الطلب وشارات الثقة</h2>
        <p class="muted">
          حدود تجريبية. تنطبق المدة على الروابط الجديدة فقط. الشارات تتحدث عند قراءة الملف والعروض وتختفي عند
          فقد الشرط.
        </p>
        <div class="form-grid form-columns">
          <label class="field"
            >مدة الرابط بالدقائق<input
              name="shareMinutes"
              type="number"
              min="1"
              max="1440"
              [(ngModel)]="rules.minutes"
              required
          /></label>
          <label class="field"
            >أقل عدد خدمات مكتملة لشارة الخبرة<input
              name="experience"
              type="number"
              min="1"
              max="100000"
              [(ngModel)]="rules.services"
              required
          /></label>
          <label class="field"
            >أقل متوسط معروض من ٥<input
              name="minAverage"
              type="number"
              min="1"
              max="5"
              step="0.1"
              [(ngModel)]="average"
              required
          /></label>
          <label class="field"
            >أقل عدد عملاء مختلفين للتقييم<input
              name="reviewers"
              type="number"
              min="2"
              max="1000"
              [(ngModel)]="rules.reviewers"
              required
          /></label>
          <label class="check-field"
            ><input type="checkbox" name="identityBadge" [(ngModel)]="rules.identity" />عرض شارة الهوية بعد
            قرار توثيق مستقل</label
          >
        </div>
        <p>
          يظل حد خصوصية التقييمات ساريًا ولو اخترت عددًا أقل. تحتاج الشارة مستند هوية ساريًا اعتمدته الإدارة.
        </p>
        <button class="button secondary" type="submit" [disabled]="busy()">
          احفظ إعدادات المشاركة والشارات
        </button>
      </form>
    }
    @if (note()) {
      <p role="status" class="feedback">{{ note() }}</p>
    }`,
})
export class TrustSettings {
  auth = inject(AccountService);
  data = signal<Policy | null>(null);
  average = 0;
  note = signal('');
  busy = signal(false);
  ngOnInit() {
    void this.save();
  }
  async save(rules?: Policy) {
    this.busy.set(true);
    try {
      const next = await this.auth.call<Policy>(
        'admin/trust',
        rules ? { ...rules, minimum: Math.round(this.average * 10) } : undefined,
      );
      this.average = next.minimum / 10;
      this.data.set(next);
      if (rules) this.note.set('تم حفظ إعدادات المشاركة والشارات.');
    } catch (e) {
      this.note.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
