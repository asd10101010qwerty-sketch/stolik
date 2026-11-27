import { msg } from '../../shared/i18n/index.ts';
// Оплата брони картой.
//
// Сейчас подключён только тестовый провайдер: он проверяет данные карты и имитирует ответ банка.
// Номер карты и CVC нигде не сохраняются и не логируются — в базу попадают только платёжная система и
// последние 4 цифры. Для реальных платежей сюда подключается провайдер (Payme, Click, Uzum, Stripe и др.)
// через его платёжную страницу: тогда данные карты вообще не проходят через наш сервер.

export type PaymentMode = 'test' | 'disabled';

export function paymentMode(): PaymentMode {
  return process.env.PAYMENT_MODE === 'disabled' ? 'disabled' : 'test';
}

export interface CardInput {
  number: string;
  expMonth: number;
  expYear: number;
  cvc: string;
  holder: string;
}

export type ChargeResult =
  | { ok: true; brand: string; last4: string }
  | { ok: false; brand: string | null; last4: string | null; reason: string };

export function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export function cardBrand(digits: string): string {
  if (/^(8600|5614)/.test(digits)) return 'Uzcard';
  if (/^9860/.test(digits)) return 'Humo';
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^220[0-4]/.test(digits)) return 'Mir';
  if (/^3[47]/.test(digits)) return 'American Express';
  return 'Card';
}

/** Проверка карты; возвращает текст ошибки для поля или null. */
export function validateCard(card: CardInput, now = new Date()): Record<string, string> | null {
  const errors: Record<string, string> = {};
  const digits = card.number.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19 || !luhnValid(digits)) errors.number = msg('Неверный номер карты');
  const year = card.expYear < 100 ? 2000 + card.expYear : card.expYear;
  const lastDay = new Date(Date.UTC(year, card.expMonth, 0, 23, 59, 59));
  if (card.expMonth < 1 || card.expMonth > 12 || lastDay.getTime() < now.getTime()) errors.exp = msg('Срок действия истёк или указан неверно');
  // У Uzcard и Humo нет CVC — им достаточно номера и срока (подтверждение приходит по SMS у реального провайдера)
  const brand = cardBrand(digits);
  const needsCvc = brand !== 'Uzcard' && brand !== 'Humo';
  if (needsCvc && !/^\d{3,4}$/.test(card.cvc)) errors.cvc = msg('CVC — 3 или 4 цифры');
  return Object.keys(errors).length ? errors : null;
}

/** Тестовые карты, на которых «банк» отказывает. Все остальные корректные номера проходят. */
const TEST_DECLINES: Record<string, string> = {
  '4000000000000002': msg('Банк отклонил оплату'),
  '4000000000009995': msg('Недостаточно средств на карте'),
};

export function chargeTestCard(card: CardInput): ChargeResult {
  const digits = card.number.replace(/\D/g, '');
  const brand = cardBrand(digits);
  const last4 = digits.slice(-4);
  const decline = TEST_DECLINES[digits];
  if (decline) return { ok: false, brand, last4, reason: decline };
  return { ok: true, brand, last4 };
}
