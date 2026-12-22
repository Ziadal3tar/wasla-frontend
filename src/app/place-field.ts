import { Component, computed, inject, input, model, signal } from '@angular/core';
import { PlatformService } from './platform.service';
import { villageKey } from './driver.model';

@Component({
  selector: 'wasla-place',
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
      }
      .options {
        max-height: 13rem;
        overflow: auto;
        border-radius: 0.65rem;
        border: 1px solid var(--line);
        background: var(--surface);
      }
      button {
        background: transparent;
        border: 0;
        text-align: start;
        cursor: pointer;
        color: var(--link);
        min-height: 2.75rem;
        padding: 0.4rem;
        font: inherit;
      }
      .options button {
        display: block;
        width: 100%;
        color: var(--ink);
        border-bottom: 1px solid var(--line);
        overflow-wrap: anywhere;
      }
      .options button:hover,
      .options button:focus-visible {
        background: var(--green-soft);
      }
    `,
  ],
  template: `
    <label class="field"
      >{{ label() }}
      <input
        [attr.name]="field()"
        [value]="value()"
        autocomplete="off"
        required
        [attr.maxlength]="officialOnly() ? 75 : 150"
        placeholder="اكتب المكان أو ابحث في الاقتراحات"
        (input)="change($any($event.target).value)"
        (keydown.escape)="open.set(false)"
      />
    </label>
    <button type="button" class="text-link" [attr.aria-expanded]="open()" (click)="toggle()">
      {{ open() ? 'إخفاء الاقتراحات' : 'اقتراحات القرى' }}
    </button>
    @if (open()) {
      <div class="options">
        @for (v of options(); track v.id) {
          <button type="button" (click)="select(v.name)">{{ v.name }} · {{ v.area }}</button>
        } @empty {
          <p class="muted">
            {{ officialOnly() ? 'اختار قرية مسجلة ومفعّلة.' : 'تقدر تستخدم المكان المكتوب.' }}
          </p>
        }
      </div>
    }
  `,
})
export class PlaceField {
  private platform = inject(PlatformService);
  officialOnly = input(false);
  field = input.required<string>();
  label = input('القرية أو المدينة أو المنطقة');
  value = model.required<string>();
  open = signal(false);
  private query = signal('');
  options = computed(() =>
    this.platform
      .villages()
      .filter(
        (v) =>
          v.enabled &&
          !this.platform.pausedRegions().includes(v.area) &&
          villageKey(v.name + ' ' + v.area).includes(this.query()),
      ),
  );
  toggle() {
    this.query.set('');
    this.open.update((v) => !v);
  }
  change(text: string) {
    this.value.set(text);
    this.query.set(villageKey(text));
    this.open.set(!!this.query() && this.options().length > 0 && !this.platform.area(text));
  }
  select(name: string) {
    this.value.set(name);
    this.open.set(false);
  }
}
