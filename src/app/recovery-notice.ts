import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { AccountService } from './account.service';

@Component({
  selector: 'wasla-recovery-notice',
  template: `
    <dialog
      #notice
      class="panel"
      aria-labelledby="recovery-title"
      (cancel)="$event.preventDefault()"
      (close)="auth.recoveryCode.set('')"
    >
      <section class="flow-stack">
        <h2 id="recovery-title">احفظ كود الاسترداد</h2>
        <p>لو نسيت كلمة المرور هتحتاج الكود ده. احفظه في مكان آمن وما تشاركوش مع حد. مش هنعرضه تاني.</p>
        <code dir="ltr">{{ auth.recoveryCode() }}</code>
        <button type="button" class="button primary" (click)="notice.close()">حفظت الكود، كمّل</button>
      </section>
    </dialog>
  `,
  styles: [
    `
      dialog {
        margin: auto;
        width: min(92vw, 30rem);
        color: inherit;
      }
      dialog::backdrop {
        background: rgb(12 32 38 / 55%);
      }
      code {
        user-select: all;
        overflow-wrap: anywhere;
        text-align: center;
        font-size: 1.1rem;
        padding: 1rem;
        background: #f3f6f6;
        border-radius: 0.75rem;
      }
    `,
  ],
})
export class RecoveryNotice implements AfterViewInit {
  protected readonly auth = inject(AccountService);
  private notice = viewChild.required<ElementRef<HTMLDialogElement>>('notice');
  ngAfterViewInit() {
    this.notice().nativeElement.showModal();
  }
}
