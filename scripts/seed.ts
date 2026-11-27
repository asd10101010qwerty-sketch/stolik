// Создаёт демо-ресторан для проверки сайта. Все данные — вымышленные и помечены как демо.
// Запуск: npm run seed
import { get, run, transaction } from '../server/db.ts';
import { hashPassword } from '../server/lib/security.ts';
import { TRIAL_DAYS } from '../server/lib/restaurants.ts';

const SLUG = 'demo';
const EMAIL = 'demo@stolik.local';
const PASSWORD = 'demo12345';

if (get('SELECT 1 FROM restaurants WHERE slug = ?', SLUG)) {
  console.log(`Демо-ресторан уже есть: /r/${SLUG}. Вход: ${EMAIL} / ${PASSWORD}`);
  process.exit(0);
}

transaction(() => {
  const { lastId: rid } = run(
    `INSERT INTO restaurants (slug, name, description, address, phone, currency, timezone, open_time, close_time,
       closed_weekdays, deposit_per_guest, trial_ends_at)
     VALUES (?, ?, ?, ?, ?, 'UZS', 'Asia/Tashkent', '11:00', '23:30', '0', ?, ?)`,
    SLUG,
    'Демо-ресторан «Тандыр»',
    'Демонстрационный ресторан для проверки бронирования. Данные вымышленные.',
    'Демо-адрес, 1',
    '+998 00 000 00 00',
    20_000 * 100,
    new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString(),
  );
  run("INSERT INTO users (restaurant_id, email, name, password_hash, role) VALUES (?, ?, 'Демо-владелец', ?, 'owner')", rid, EMAIL, hashPassword(PASSWORD));

  const tables: [string, number, number, string, 'round' | 'square' | 'rect', number, number][] = [
    ['1', 1, 2, 'У окна', 'round', 12, 18],
    ['2', 1, 2, 'У окна', 'round', 12, 44],
    ['3', 2, 4, 'Зал', 'square', 36, 22],
    ['4', 2, 4, 'Зал', 'square', 36, 56],
    ['5', 4, 6, 'Зал', 'rect', 62, 24],
    ['6', 4, 6, 'Зал', 'rect', 62, 60],
    ['7', 2, 4, 'Терраса', 'round', 88, 16],
    ['8', 2, 4, 'Терраса', 'round', 88, 46],
    ['VIP', 6, 10, 'Кабинет', 'rect', 30, 86],
  ];
  for (const t of tables) {
    run('INSERT INTO dining_tables (restaurant_id, label, seats_min, seats_max, zone, shape, x, y) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', rid, ...t);
  }

  const menu: Record<string, [string, string, number][]> = {
    'Салаты': [
      ['Ачичук', 'Томаты, лук, базилик', 28_000],
      ['Салат с бараниной', 'Тёплая баранина, овощи, кунжут', 52_000],
    ],
    'Горячее': [
      ['Плов по-ташкентски', 'Рис девзира, баранина, нут', 58_000],
      ['Шашлык из баранины', '2 шампура, лук, зелень', 64_000],
      ['Лагман', 'Ручная лапша, говядина, овощи', 46_000],
    ],
    'Выпечка': [
      ['Самса из тандыра', 'Говядина, лук', 14_000],
      ['Лепёшка', 'Из тандыра', 6_000],
    ],
    'Напитки': [
      ['Чай зелёный, чайник', '', 12_000],
      ['Лимонад домашний', '0,5 л', 22_000],
    ],
  };
  let sort = 0;
  for (const [category, dishes] of Object.entries(menu)) {
    const { lastId: cid } = run('INSERT INTO menu_categories (restaurant_id, name, sort) VALUES (?, ?, ?)', rid, category, sort++);
    dishes.forEach(([name, description, price], i) => {
      run('INSERT INTO dishes (restaurant_id, category_id, name, description, price, sort) VALUES (?, ?, ?, ?, ?, ?)', rid, cid, name, description, price * 100, i);
    });
  }
});

console.log(`Готово. Страница брони: /r/${SLUG}. Вход в админку: ${EMAIL} / ${PASSWORD}`);
