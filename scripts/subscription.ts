// Служебная команда для проверки подписки, пока оплата не подключена.
//   npm run subscription -- <slug> status
//   npm run subscription -- <slug> expire-trial      — закончить пробный период сейчас
//   npm run subscription -- <slug> extend <дней>     — отметить оплату на N дней
import { run } from '../server/db.ts';
import { restaurantBySlug, subscriptionOf } from '../server/lib/restaurants.ts';

const [slug, action, arg] = process.argv.slice(2);
if (!slug || !action) {
  console.log('Использование: npm run subscription -- <slug> status | expire-trial | extend <дней>');
  process.exit(1);
}

const r = restaurantBySlug(slug);
const now = new Date().toISOString();

if (action === 'expire-trial') {
  run('UPDATE restaurants SET trial_ends_at = ?, paid_until = NULL WHERE id = ?', now, r.id);
} else if (action === 'extend') {
  const days = Number(arg);
  if (!Number.isInteger(days) || days <= 0) {
    console.log('Укажите количество дней, например: extend 30');
    process.exit(1);
  }
  // Оплаченный период начинается после пробного и после уже оплаченного
  const base = Math.max(Date.now(), Date.parse(r.trial_ends_at), r.paid_until ? Date.parse(r.paid_until) : 0);
  run('UPDATE restaurants SET paid_until = ? WHERE id = ?', new Date(base + days * 86_400_000).toISOString(), r.id);
} else if (action !== 'status') {
  console.log(`Неизвестное действие: ${action}`);
  process.exit(1);
}

console.log(subscriptionOf(restaurantBySlug(slug)));
