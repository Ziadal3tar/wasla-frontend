import { Component, input } from '@angular/core';
import { dateTime, money, number } from './demo';
import { addressText, PAYMENT_LABELS, RequestData, SERVICES } from './order.model';

@Component({
  selector: 'wasla-request-summary',
  templateUrl: './request-summary.html',
})
export class RequestSummary {
  readonly request = input.required<RequestData>();
  protected readonly services = SERVICES;
  protected readonly address = addressText;
  protected readonly date = dateTime;
  protected readonly currency = money;
  protected readonly number = number;
  protected readonly payment = PAYMENT_LABELS;
}

