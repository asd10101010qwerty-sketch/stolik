import { Link } from 'react-router-dom';
import {
  ArrowRight, BellRing, CalendarCheck, CalendarDays, Check, ChefHat, CircleX, Clock, CreditCard, Share2,
  LayoutDashboard, MapPin, Phone, Printer, QrCode, Receipt, ShieldCheck, Smartphone, Store, Users, Utensils,
} from 'lucide-react';
import { Logo, ThemeToggle } from '../components/ui.tsx';
import { useEffect, useState } from 'react';
import { useSession } from '../lib/session.tsx';
import { api } from '../lib/api.ts';
import { useDocumentTitle } from '../lib/useDocumentTitle.ts';
import { useReveal } from '../lib/useReveal.ts';
import { HeroDemo } from './landing/HeroDemo.tsx';
import { FloorDemo } from './landing/FloorDemo.tsx';
import { LanguageSwitcher, useI18n } from '../lib/i18n.tsx';
import { weekdayShortByIndex } from '../lib/format.ts';
import { msg } from '@shared/i18n/index.ts';

const FLOW = [
  { icon: QrCode, title: msg('Гость сканирует QR-код'), text: msg('Код стоит на входе, на столах, в Instagram или на картах. Он открывает страницу только для брони — без меню сайта, акций и лишних кнопок.') },
  { icon: CalendarDays, title: msg('Выбирает дату, время и столик'), text: msg('Видит только реально свободное время и столики под свою компанию. Занятое зачёркнуто, неподходящее — не нажимается.') },
  { icon: Utensils, title: msg('Заказывает блюда заранее'), text: msg('Необязательно. Кухня заранее знает, что готовить, а гость не ждёт заказ после прихода.') },
  { icon: CreditCard, title: msg('Оплачивает картой'), text: msg('Депозит и предзаказ оплачиваются сразу. Пока гость вводит карту, столик 15 минут держится за ним и никому другому не достанется.') },
  { icon: LayoutDashboard, title: msg('Бронь появляется в панели'), text: msg('Вы видите, кто, когда, за каким столиком и что заказал. Отмечаете, пришёл ли гость.') },
];

const COMPARE = [
  [msg('Гость звонит в часы пик, а трубку некому взять'), msg('Гость бронирует сам в любое время, даже ночью')],
  [msg('Администратор записывает в тетрадь и путает столики'), msg('Система не даст занять один столик дважды')],
  [msg('«Придём, наверное» — и столик пустует весь вечер'), msg('Депозит оплачен картой — гость приходит')],
  [msg('Заказ начинают готовить, когда гость уже сел'), msg('Предзаказ виден заранее, кухня готова')],
  [msg('Неясно, сколько броней было за неделю'), msg('Брони, гости и выручка по дням — в панели')],
];

const FOR_GUEST = [
  { icon: Smartphone, text: msg('Открывается с телефона за секунду, ничего не нужно устанавливать') },
  { icon: Users, text: msg('Показывает только столики, подходящие под размер компании') },
  { icon: MapPin, text: msg('План зала: у окна, в зале, на террасе — гость выбирает сам') },
  { icon: Receipt, text: msg('Сразу видно итоговую сумму: депозит и блюда') },
  { icon: CalendarCheck, text: msg('Ссылка на бронь с кодом — назвать на входе') },
];

const FOR_OWNER = [
  { icon: LayoutDashboard, text: msg('Обзор дня: брони, гости, выручка, неявки') },
  { icon: Phone, text: msg('Брони по телефону вносятся в ту же систему') },
  { icon: Store, text: msg('План зала мышью или пальцем: перетащили столик — гости видят новый план') },
  { icon: ChefHat, text: msg('Меню с ценами; блюдо можно скрыть, если закончилось') },
  { icon: Clock, text: msg('Часы работы, выходные, длительность брони, размер депозита') },
  { icon: ShieldCheck, text: msg('Журнал действий: кто и что поменял') },
];

const QR_PLACES = [
  { icon: Store, title: msg('На входе и в окне'), text: msg('Прохожие бронируют на вечер, даже когда вы закрыты.') },
  { icon: Printer, title: msg('На столах'), text: msg('Гость сразу бронирует следующий визит.') },
  { icon: Share2, title: msg('В соцсетях'), text: msg('Ссылка в шапке профиля и в историях.') },
  { icon: MapPin, title: msg('На картах'), text: msg('Ссылка на бронь в карточке заведения на картах.') },
];

const FAQ = [
  { q: msg('Сколько стоит?'), a: msg('Первые 30 дней — бесплатно, со всеми функциями и без карты при регистрации. Стоимость подписки после пробного периода сообщим отдельно, до его окончания.') },
  { q: msg('Что будет, когда пробный месяц закончится?'), a: msg('Онлайн-бронь для гостей приостановится, а панель попросит оформить подписку. Брони, столы, меню и настройки сохранятся — после оплаты всё продолжит работать как было.') },
  { q: msg('Какие карты можно принимать?'), a: msg('Оплата брони — только банковской картой. Подключение платёжной системы сейчас в работе: пока оплата работает в тестовом режиме, деньги не списываются.') },
  { q: msg('Что нужно, чтобы начать?'), a: msg('Зарегистрироваться, добавить столики с количеством мест, по желанию — меню, и распечатать QR-код из панели. Всё делается в панели, программист не нужен.') },
  { q: msg('А если гость не придёт?'), a: msg('Вы отмечаете неявку в панели. Депозит, который гость оплатил при брони, — ваша защита от пустых столиков. Размер депозита на гостя задаёте сами, можно поставить 0.') },
  { q: msg('Можно ли вносить брони по телефону?'), a: msg('Да. В панели есть «Новая бронь»: такие брони подтверждаются сразу, без онлайн-оплаты, и занимают столик так же, как онлайн-брони.') },
  { q: msg('Нужно ли устанавливать приложение?'), a: msg('Нет. И гостю, и вам достаточно браузера на телефоне или компьютере.') },
];

const PREVIEW_BARS = [3, 5, 4, 7, 9, 12, 10];

const PRICE_LIST = [
  msg('Страница брони по QR-коду'), msg('Оплата брони картой'), msg('План зала и столы'),
  msg('Меню и предзаказ'), msg('Брони по телефону'), msg('Статистика и журнал действий'),
];

const DEMO_SLUG = 'demo';

/** Кнопка демо показывается, только если демо-ресторан есть в базе (создаётся командой npm run seed). */
function useDemoAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api.get(`/api/public/r/${DEMO_SLUG}`, controller.signal).then(
      () => setAvailable(true),
      () => setAvailable(false),
    );
    return () => controller.abort();
  }, []);
  return available;
}

export function Landing() {
  const { t, tn } = useI18n();
  const { user } = useSession();
  useDocumentTitle(t('Stolik — онлайн-бронь столиков для ресторанов'));
  useReveal();
  const hasDemo = useDemoAvailable();
  const ctaTo = user ? '/admin' : '/register';
  const ctaLabel = user ? t('Открыть панель') : t('Начать бесплатно');

  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="landing-nav__inner">
          <Logo />
          <nav className="landing-nav__links" aria-label={t('Разделы страницы')}>
            <a href="#how">{t('Как работает')}</a>
            <a href="#floor">{t('План зала')}</a>
            <a href="#features">{t('Возможности')}</a>
            <a href="#faq">{t('Вопросы')}</a>
          </nav>
          <div className="landing-nav__actions">
            <LanguageSwitcher compact />
            <ThemeToggle />
            {user ? (
              <Link className="btn btn--dark btn--sm" to="/admin">{t('Открыть панель')}</Link>
            ) : (
              <>
                <Link className="btn btn--ghost btn--sm landing-nav__login" to="/login">{t('Войти')}</Link>
                <Link className="btn btn--dark btn--sm" to="/register">{t('Подключить')}</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main">
        {/* ——— Первый экран ——— */}
        <section className="hero">
          <div className="hero__text">
            <p className="section-title hero__kicker">{t('Онлайн-бронь для ресторанов и кафе')}</p>
            <h1 className="hero__title">
              <span className="hero__line" style={{ animationDelay: '60ms' }}>{t('Гость сам выбирает')}</span>
              <span className="hero__line" style={{ animationDelay: '160ms' }}>{t('столик')} <em style={{ whiteSpace: 'nowrap' }}>{t('и платит')}</em></span>
              <span className="hero__line" style={{ animationDelay: '260ms' }}>{t('картой.')}</span>
            </h1>
            <p className="hero__lead">
              {t('Один QR-код — и гость за минуту выбирает дату, время, столик на плане зала, блюда и оплачивает бронь.')}{' '}
              {t('Вы получаете подтверждённую бронь вместо звонка «а вдруг придём».')}
            </p>
            <div className="hero__cta">
              <Link className="btn btn--primary btn--lg" to={ctaTo}>{ctaLabel} <ArrowRight aria-hidden="true" /></Link>
              {hasDemo && <Link className="btn btn--lg" to={`/r/${DEMO_SLUG}`}>{t('Демо-страница брони')}</Link>}
            </div>
            <dl className="hero__facts">
              <div><dt className="num">30</dt><dd>{t('дней бесплатно, без карты')}</dd></div>
              <div><dt className="num">15</dt><dd>{t('минут столик держится, пока гость платит')}</dd></div>
              <div><dt className="num">0</dt><dd>{t('приложений устанавливать не нужно')}</dd></div>
            </dl>
          </div>
          <div className="hero__demo">
            <HeroDemo />
          </div>
        </section>

        <div className="ticker" aria-hidden="true">
          <div className="ticker__track">
            {[0, 1].map((k) => (
              <span key={k}>
                {t('Дата')} <i /> {t('Время')} <i /> {t('Столик на плане')} <i /> {t('Предзаказ блюд')} <i /> {t('Оплата картой')} <i /> {t('QR-код')} <i /> {t('Панель управления')} <i />
              </span>
            ))}
          </div>
        </div>

        {/* ——— Было / стало ——— */}
        <section className="section compare" aria-labelledby="compare-title">
          <div className="section__head" data-reveal>
            <p className="section-title">{t('Зачем это ресторану')}</p>
            <h2 id="compare-title">{t('Бронь по телефону теряет гостей и деньги')}</h2>
          </div>
          <div className="compare__table" role="table" aria-label={t('Бронь по телефону и через Stolik')}>
            <div className="compare__row compare__row--head" role="row">
              <span role="columnheader">{t('По телефону')}</span>
              <span role="columnheader">{t('Через Stolik')}</span>
            </div>
            {COMPARE.map(([before, after], i) => (
              <div className="compare__row" role="row" key={before} data-reveal style={{ transitionDelay: `${i * 70}ms` }}>
                <span role="cell" className="compare__before"><CircleX aria-hidden="true" />{t(before)}</span>
                <span role="cell" className="compare__after"><Check aria-hidden="true" />{t(after)}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ——— Как работает ——— */}
        <section className="section flow" id="how" aria-labelledby="flow-title">
          <div className="section__head section__head--side" data-reveal>
            <p className="section-title">{t('Как это работает')}</p>
            <h2 id="flow-title">{t('Пять шагов — и столик ваш')}</h2>
            <p className="muted">{t('Гостю не нужно звонить, регистрироваться или ставить приложение.')}</p>
          </div>
          <ol className="flow-list">
            {FLOW.map(({ icon: Icon, title, text }, i) => (
              <li key={title} data-reveal style={{ transitionDelay: `${i * 60}ms` }}>
                <span className="flow-list__n num">{String(i + 1).padStart(2, '0')}</span>
                <span className="flow-list__icon"><Icon aria-hidden="true" /></span>
                <div>
                  <h3>{t(title)}</h3>
                  <p>{t(text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* ——— Интерактивный план ——— */}
        <section className="section floor-section" id="floor" aria-labelledby="floor-title">
          <div className="floor-section__text" data-reveal>
            <p className="section-title">{t('Попробуйте сами')}</p>
            <h2 id="floor-title">{t('Гость видит зал, а не список')}</h2>
            <p>
              {t('Укажите размер компании — подходящие свободные столики станут активными. Занятые заштрихованы, слишком маленькие или большие не нажимаются. Ровно так это работает у гостя.')}
            </p>
            <ul className="mini-list">
              <li><Check aria-hidden="true" />{t('Зоны: у окна, зал, терраса, кабинет')}</li>
              <li><Check aria-hidden="true" />{t('Расстановку меняете в панели перетаскиванием')}</li>
              <li><Check aria-hidden="true" />{t('Отключённый столик гости не видят')}</li>
            </ul>
          </div>
          <div className="floor-section__demo" data-reveal>
            <FloorDemo />
            <p className="demo__caption">{t('Пример зала. Столики 2 и 5 в примере заняты.')}</p>
          </div>
        </section>

        {/* ——— Возможности ——— */}
        <section className="section features" id="features" aria-labelledby="features-title">
          <div className="section__head" data-reveal>
            <p className="section-title">{t('Возможности')}</p>
            <h2 id="features-title">{t('Удобно гостю. Понятно вам.')}</h2>
          </div>
          <div className="features__cols">
            <div className="features__col" data-reveal>
              <h3><Smartphone aria-hidden="true" />{t('Для гостя')}</h3>
              <ul>
                {FOR_GUEST.map(({ icon: Icon, text }) => <li key={text}><Icon aria-hidden="true" />{t(text)}</li>)}
              </ul>
            </div>
            <div className="features__col features__col--dark" data-reveal style={{ transitionDelay: '100ms' }}>
              <h3><LayoutDashboard aria-hidden="true" />{t('Для ресторана')}</h3>
              <ul>
                {FOR_OWNER.map(({ icon: Icon, text }) => <li key={text}><Icon aria-hidden="true" />{t(text)}</li>)}
              </ul>
            </div>
          </div>
        </section>

        {/* ——— Превью панели ——— */}
        <section className="section panel-preview" aria-labelledby="preview-title">
          <div className="panel-preview__text" data-reveal>
            <p className="section-title">{t('Панель управления')}</p>
            <h2 id="preview-title">{t('Весь вечер — на одном экране')}</h2>
            <p>
              {t('Сколько броней сегодня, кто ещё не оплатил, кто придёт следующим. Отметка «гость пришёл» или «не пришёл» в одно касание — с телефона администратора у входа.')}
            </p>
            <p className="muted small">{t('Ниже — пример с вымышленными данными.')}</p>
          </div>
          <div className="preview-window" data-reveal aria-hidden="true">
            <div className="preview-window__bar"><i /><i /><i /><span>{t('Обзор')}</span></div>
            <div className="preview-window__body">
              <div className="preview-kpis">
                <div><small>{t('Сегодня')}</small><b className="num">12</b><span>{tn('guests', 38)}</span></div>
                <div><small>{t('Ждут оплаты')}</small><b className="num">2</b><span>{t('столик держится')}</span></div>
                <div><small>{t('Неявки')}</small><b className="num">4%</b><span>{t('за неделю')}</span></div>
              </div>
              <div className="preview-chart">
                {PREVIEW_BARS.map((v, i) => (
                  <span key={i} className="preview-chart__col">
                    <span className="preview-chart__bar" style={{ height: `${(v / 12) * 100}%`, transitionDelay: `${300 + i * 70}ms` }} />
                    <small>{weekdayShortByIndex(i)}</small>
                  </span>
                ))}
              </div>
              <ul className="preview-agenda">
                <li><b className="num">19:00</b><span>{t('Алишер')} · {tn('guests', 4)} · {t('стол {label}', { label: 5 })}</span><em className="badge badge--success">{t('Подтверждена')}</em></li>
                <li><b className="num">19:30</b><span>{t('Мадина')} · {tn('guests', 2)} · {t('стол {label}', { label: 1 })}</span><em className="badge badge--warning">{t('Ждёт оплаты')}</em></li>
                <li><b className="num">20:00</b><span>{t('Сергей')} · {tn('guests', 6)} · VIP</span><em className="badge badge--success">{t('Подтверждена')}</em></li>
              </ul>
            </div>
          </div>
        </section>

        {/* ——— Где разместить QR ——— */}
        <section className="section qr-places" aria-labelledby="qr-title">
          <div className="section__head" data-reveal>
            <p className="section-title">{t('QR-код')}</p>
            <h2 id="qr-title">{t('Один код — везде, где вас видят гости')}</h2>
            <p className="muted">{t('Скачайте PNG или SVG для типографии, либо распечатайте готовую карточку на стол прямо из панели.')}</p>
          </div>
          <ul className="qr-places__list">
            {QR_PLACES.map(({ icon: Icon, title, text }, i) => (
              <li key={title} data-reveal style={{ transitionDelay: `${i * 70}ms` }}>
                <Icon aria-hidden="true" />
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* ——— Цена ——— */}
        <section className="price" aria-labelledby="price-title" data-reveal>
          <div className="price__main">
            <p className="section-title">{t('Пробный период')}</p>
            <h2 id="price-title"><span className="num">30</span> {t('дней бесплатно')}</h2>
            <p>{t('Все функции с первого дня. Карта при регистрации не нужна. Когда пробный месяц закончится, панель попросит оформить подписку — все данные сохранятся.')}</p>
            <Link className="btn btn--primary btn--lg" to={ctaTo}>{user ? t('Открыть панель') : t('Подключить ресторан')} <ArrowRight aria-hidden="true" /></Link>
          </div>
          <ul className="price__list">
            {PRICE_LIST.map((x) => (
              <li key={x}><Check aria-hidden="true" />{t(x)}</li>
            ))}
          </ul>
        </section>

        {/* ——— Вопросы ——— */}
        <section className="section faq" id="faq" aria-labelledby="faq-title">
          <div className="section__head section__head--side" data-reveal>
            <p className="section-title">{t('Вопросы')}</p>
            <h2 id="faq-title">{t('Частые вопросы')}</h2>
          </div>
          <div className="faq__list">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="faq__item" data-reveal>
                <summary>{t(q)}<span className="faq__icon" aria-hidden="true" /></summary>
                <p>{t(a)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="final-cta" data-reveal>
          <BellRing aria-hidden="true" />
          <h2>{t('Пусть гости бронируют, пока вы готовите')}</h2>
          <Link className="btn btn--primary btn--lg" to={ctaTo}>{ctaLabel} <ArrowRight aria-hidden="true" /></Link>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer__inner">
          <Logo />
          <nav aria-label={t('Ссылки внизу страницы')}>
            <a href="#how">{t('Как работает')}</a>
            <a href="#features">{t('Возможности')}</a>
            <a href="#faq">{t('Вопросы')}</a>
            <Link to="/login">{t('Вход для ресторанов')}</Link>
          </nav>
          <span className="muted small">{t('Онлайн-бронирование столиков')}</span>
        </div>
      </footer>
    </div>
  );
}
