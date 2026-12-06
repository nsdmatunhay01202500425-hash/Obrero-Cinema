import './style.css';
type R = Record<string, any>;
let s: R = {},
  csrf = '',
  page = 'movies',
  mode = 'login',
  busy = false,
  focus = 0,
  seats: number[] = [],
  avail: R = {},
  q: R = {},
  operation = crypto.randomUUID(),
  verified: R | null = null,
  reports: R = {},
  query = '',
  from = '',
  to = '',
  ticketTab = 'upcoming';
let selectedDate = '',
  draft: R | null = null,
  draftImage = '',
  reportView = 'details',
  sales: R = { daily: [] },
  salesYear = Number(
    new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Manila' }).format(new Date()),
  ),
  salesMonth = Number(
    new Intl.DateTimeFormat('en', { month: 'numeric', timeZone: 'Asia/Manila' }).format(new Date()),
  ),
  movieFilter = '',
  salesSearch = '',
  salesPage = 1;
let accountSearch = '',
  accountRole = 'ALL',
  accountSort = 'name',
  accountDescending = false;
const app = document.querySelector<HTMLDivElement>('#app')!;
const e = (v: any) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const money = (v: any) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(v || 0));
const date = (v: any) =>
  new Date(v).toLocaleDateString('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' });
const time = (v: any) =>
  new Date(v).toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  });
const duration = (a: any, b: any) => time(a) + '–' + time(b);
const bookingTime = (v: any) => date(v) + ' ' + time(v) + ' PHT';
const dayKey = (v: any) =>
  new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Manila',
  }).format(new Date(v));
const list = (k: string): R[] => s[k] || [];
const role = () => s.user?.role || '';
const label = (n: number) =>
  String.fromCharCode(65 + Math.floor((n - 1) / 6)) + (((n - 1) % 6) + 1);
const btn = (text: string, action: string, id: any = '', cls = '') =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${text}</button>`;
const field = (text: string, name: string, type = 'text', value: any = '', attrs = 'required') =>
  `<label class="field"><span>${text}</span><input type="${type}" name="${name}" value="${e(value)}" ${attrs}></label>`;
const select = (
  text: string,
  name: string,
  values: R[],
  key: string,
  title: string,
  current: any = '',
) =>
  `<label class="field"><span>${text}</span><select name="${name}" required>${values.map((v) => `<option value="${e(v[key])}" ${String(v[key]) === String(current) ? 'selected' : ''}>${e(v[title])}</option>`).join('')}</select></label>`;
const table = (heads: string[], rows: string[]) =>
  rows.length
    ? `<div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
    : '<div class="empty">No records in this view.</div>';
const tag = (v: any) =>
  `<span class="pill ${['ACTIVE', 'Confirmed', 'Admitted', 'Reconciled'].includes(v) ? 'good' : ''}">${e(v)}</span>`;
const brand = () =>
  `<div class="brand"><img src="/logo.png" alt="Obrero Cinema" style="width:210px;max-width:100%;height:auto"></div>`;
const heading = (title: string, sub: string, actions = '') =>
  `<div class="heading"><div><h1>${title}</h1><p class="muted">${sub}</p></div>${actions}</div>`;
function poster(m: R) {
  return `<div class="poster ${['space', 'letter', 'city'].includes(m.poster) ? e(m.poster) : ''}">${/^(https:\/\/|data:image\/(png|jpeg);base64,)/.test(String(m.poster)) ? `<img src="${e(m.poster)}" alt="${e(m.title)} poster">` : `<span>OBRERO CINEMA PRESENTS</span><b>${e(m.title)}</b><span>${e(m.genre)}</span>`}</div>`;
}
function toast(text: string, bad = false) {
  const d = document.createElement('div');
  d.className = 'toast' + (bad ? ' bad' : '');
  d.textContent = text;
  document.querySelector('#toasts')!.append(d);
  setTimeout(() => d.remove(), 6500);
}
async function api(path: string, data?: R) {
  const r = await fetch('/api' + path, {
    method: data ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: data ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const out = await r.json();
  if (!r.ok) {
    if (r.status === 401 && path !== '/login') {
      s = {};
      auth();
    }
    throw Error(out.error || 'Request failed');
  }
  return out;
}
async function run(f: () => Promise<void>) {
  if (busy) return;
  busy = true;
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('button')].filter(
    (b) => !b.disabled,
  );
  buttons.forEach((b) => (b.disabled = true));
  try {
    await f();
  } catch (err) {
    toast((err as Error).message, true);
  } finally {
    busy = false;
    buttons.forEach((b) => {
      if (b.isConnected) b.disabled = false;
    });
  }
}
function close() {
  document.querySelector('.modal-backdrop')?.remove();
}
function modal(title: string, html: string) {
  close();
  const d = document.createElement('div');
  d.className = 'modal-backdrop';
  d.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${e(title)}"><div class="modal-head"><h2>${e(title)}</h2>${btn('×', 'close', '', 'close')}</div>${html}</section>`;
  document.body.append(d);
  d.querySelector<HTMLInputElement>('input')?.focus();
}
function form(title: string, id: string, html: string, save = 'Save') {
  modal(
    title,
    `<form id="${id}">${html}<div class="actions">${btn('Cancel', 'close')}<button class="primary" type="submit">${save}</button></div></form>`,
  );
}
function auth(error = '') {
  document.body.className = '';
  const reg = mode !== 'login';
  app.innerHTML = `<div class="auth"><section class="auth-story">${brand()}<div class="auth-copy"><div class="eyebrow">The big screen awaits <span>—</span></div><h1>Your next<br>movie starts<br><em>here.</em></h1><p>Find your screening. Choose your seat.<br>Enjoy the story.</p></div></section><section class="auth-form"><h1>${reg ? 'Create your account' : 'Welcome back.'}</h1><p class="muted">${reg ? 'Customer accounts are active immediately.' : 'Sign in to Obrero Cinema.'}</p>${error ? `<div class="error">${e(error)}</div>` : ''}<form id="auth">${reg ? field('Full name', 'display_name') : ''}${field('Email', 'email', 'email', '', 'required autocomplete="username"')}<div class="password-field">${field('Password', 'password', 'password', '', 'required minlength="8" autocomplete="' + (reg ? 'new-password' : 'current-password') + '"')}<button type="button" class="password-toggle" data-action="show-password" aria-pressed="false">Show</button></div>${reg ? field('Confirm password', 'confirm', 'password', '', 'required minlength="8" autocomplete="new-password"') : ''}<button class="primary" type="submit">${reg ? 'Create account' : 'Sign in'}</button></form><div class="auth-links">${btn(reg ? 'Back to sign in' : 'Create customer account', 'auth', reg ? 'login' : 'customer')}</div><p class="muted"><small>For password assistance, contact the Administrator.</small></p></section></div>`;
}

const nav: R = {
  CUSTOMER: [
    ['movies', 'Movies'],
    ['tickets', 'My tickets'],
    ['account', 'Account'],
  ],
  CINEMA_STAFF: [
    ['catalog', 'Movies'],
    ['showtimes', 'Showtimes'],
    ['admission', 'Verify admission'],
    ['account', 'Account'],
  ],
  ADMINISTRATOR: [
    ['users', 'Accounts'],
    ['reports', 'Reports'],
    ['mart', 'Data mart'],
    ['audit', 'Audit trail'],
    ['account', 'Account'],
  ],
};
async function load() {
  s = await api('/state');
  if (role() === 'ADMINISTRATOR') {
    sales = await api('/sales-summary?year=' + salesYear + '&month=' + salesMonth);
    reports = await api('/reports' + (from && to ? '?from=' + from + '&to=' + to : ''));
  }
  render();
}
function render() {
  if (!s.user) {
    auth();
    return;
  }
  document.body.className = role() === 'CUSTOMER' ? '' : 'operational';
  app.innerHTML = `<header>${brand()}<nav>${nav[role()].map(([p, n]: string[]) => btn(n, 'nav', p, page === p ? 'active' : '')).join('')}</nav><div class="actions"><span>${e(s.user.name)} <small>· ${e(role().replaceAll('_', ' '))}</small></span>${btn('Sign out', 'logout')}</div></header><main>${content()}<footer>Obrero Cinema · One auditorium · Simulated payments · Asia/Manila time</footer></main>`;
}
function ticket(b: R) {
  return `<div class="ticket"><small>BOOKING REFERENCE</small><h2 class="reference">${e(b.reference)}</h2><h2>${e(b.title_snapshot)}</h2><p>${date(b.starts_at_snapshot)}<br><strong>${duration(b.starts_at_snapshot, b.ends_at_snapshot)}</strong></p><p>Auditorium 1 · Seats <strong>${e(b.seat_labels || seats.map(label).join(', '))}</strong></p><p>${b.quantity} ticket(s) · ${money(b.total)}</p><p>${b.admitted_at ? 'Admitted ' + date(b.admitted_at) + ' ' + time(b.admitted_at) : 'Confirmed · Show your booking reference at admission.'}</p></div>`;
}
function filterAccounts(
  users: R[],
  search: string,
  filter: string,
  sort: string,
  descending: boolean,
): R[] {
  const needle = search.trim().toLocaleLowerCase();
  const field = sort === 'role' ? 'role' : sort === 'status' ? 'status' : 'display_name';
  const cmp = (a: unknown, b: unknown) =>
    String(a ?? '').localeCompare(String(b ?? ''), undefined, {
      sensitivity: 'base',
      numeric: true,
    });
  return users
    .filter(
      (u) =>
        (filter === 'ALL' || u.role === filter) &&
        (!needle ||
          String(u.display_name ?? '')
            .toLocaleLowerCase()
            .includes(needle) ||
          String(u.email ?? '')
            .toLocaleLowerCase()
            .includes(needle)),
    )
    .sort(
      (a, b) =>
        (descending ? -1 : 1) * cmp(a[field], b[field]) ||
        cmp(a.display_name, b.display_name) ||
        Number(a.user_id) - Number(b.user_id),
    );
}
const accountRoles = [
  ['ALL', 'All'],
  ['CUSTOMER', 'Customers'],
  ['CINEMA_STAFF', 'Cinema Staff'],
  ['ADMINISTRATOR', 'Administrators'],
];
const matchingAccounts = () =>
  filterAccounts(list('users'), accountSearch, accountRole, accountSort, accountDescending);
function accountTable(users: R[]) {
  return table(
    ['Person', 'Role', 'Status', 'Actions'],
    users.map(
      (u) =>
        `<tr><td><strong>${e(u.display_name)}</strong><br><small>${e(u.email)}</small></td><td>${e(u.role.replaceAll('_', ' '))}</td><td>${tag(u.status)}</td><td><div class="actions">${btn(u.status === 'ACTIVE' ? 'Deactivate' : 'Activate', 'status', u.user_id)}${btn('Reset password', 'password', u.user_id)}${u.role !== 'CUSTOMER' ? btn('Change role', 'role', u.user_id) : ''}</div></td></tr>`,
    ),
  );
}
function accountCount(users: R[]) {
  return `Showing ${users.length} of ${list('users').length} accounts`;
}
function updateAccounts() {
  const users = matchingAccounts();
  const body = document.querySelector('#account-results'),
    count = document.querySelector('#account-count');
  if (body) body.innerHTML = accountTable(users);
  if (count) count.textContent = accountCount(users);
  document.querySelectorAll<HTMLButtonElement>('[data-action="account-filter"]').forEach((b) => {
    const active = b.dataset.id === accountRole;
    b.classList.toggle('primary', active);
    b.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-action="account-direction"]').forEach((b) => {
    const active = (b.dataset.id === 'desc') === accountDescending;
    b.classList.toggle('primary', active);
    b.setAttribute('aria-pressed', String(active));
  });
}
function accountView() {
  const users = matchingAccounts();
  return (
    heading(
      'Accounts & roles',
      'Only Administrators create staff accounts.',
      btn('Create staff account', 'staff-create', '', 'primary'),
    ) +
    `<section class="panel account-toolbar" aria-label="Account filters"><input id="account-search" class="search account-search" type="search" aria-label="Search accounts by name or email" placeholder="Search by name or email…" value="${e(accountSearch)}"><div class="account-filter-group"><span class="muted">Show:</span><div class="account-filters" role="group" aria-label="Filter by account role">${accountRoles.map(([id, title]) => `<button type="button" data-action="account-filter" data-id="${id}" class="${accountRole === id ? 'primary' : ''}" aria-pressed="${accountRole === id}">${title}</button>`).join('')}</div></div><div class="account-sort-group"><label for="account-sort" class="muted">Sort by:</label><select id="account-sort" aria-label="Sort accounts">${[
      ['name', 'Name'],
      ['role', 'Role'],
      ['status', 'Status'],
    ]
      .map(
        ([id, title]) =>
          `<option value="${id}" ${accountSort === id ? 'selected' : ''}>${title}</option>`,
      )
      .join(
        '',
      )}</select><div class="account-direction" role="group" aria-label="Sort direction"><button type="button" data-action="account-direction" data-id="asc" class="${!accountDescending ? 'primary' : ''}" aria-pressed="${!accountDescending}" aria-label="Ascending" title="Ascending">↑</button><button type="button" data-action="account-direction" data-id="desc" class="${accountDescending ? 'primary' : ''}" aria-pressed="${accountDescending}" aria-label="Descending" title="Descending">↓</button></div></div></section><section class="panel"><p id="account-count" class="muted account-count" aria-live="polite">${accountCount(users)}</p><div id="account-results">${accountTable(users)}</div></section>`
  );
}
function content(): string {
  if (page === 'account')
    return (
      heading('My account', 'Your role is managed by the Administrator.') +
      `<section class="panel" style="max-width:650px"><form id="profile">${field('Full name', 'display_name', 'text', s.user.name)}${field('Email', 'email', 'email', s.user.email, 'readonly')}${field('Role', 'role', 'text', role().replaceAll('_', ' '), 'readonly')}<button class="primary" type="submit">Save profile</button></form></section>`
    );
  if (page === 'movies')
    return `<section class="hero"><div><div class="eyebrow">Now booking at Obrero Cinema</div><h1>Find your next movie.</h1><p class="muted">Choose a screening, pick your seats, and enjoy the story.</p><p>One cinema · One auditorium</p></div>${list('movies')[0] ? poster(list('movies')[0]) : ''}</section>${heading('Movies & showtimes', 'Browse our movie catalog.', `<input id="search" class="search" aria-label="Search movies" placeholder="Search movies…" value="${e(query)}">`)}<div class="grid">${
      list('movies')
        .filter((m) => m.title.toLowerCase().includes(query.toLowerCase()))
        .map(
          (m) =>
            `<article class="card">${poster(m)}<div class="card-body"><h2>${e(m.title)}</h2><p class="muted">${e(m.genre)} · ${m.runtime_minutes} min</p>${btn('View showtimes', 'movie', m.movie_id, 'primary')}</div></article>`,
        )
        .join('') || '<p>No matching movies.</p>'
    }</div>`;
  if (page === 'movie') {
    const m = list('movies').find((m) => m.movie_id === focus);
    return m ? moviePage(m) : '<p>Movie unavailable.</p>';
  }
  if (page === 'movie-preview' && draft)
    return (
      heading('Preview movie page', 'Review how this movie will look to customers.') +
      moviePage({ ...draft, poster: draftImage || draft.poster }, true) +
      `<div class="preview-actions">${btn('Cancel', 'draft-cancel')}<span class="muted">Preview only · Nothing has been saved yet.</span><div class="actions">${btn('Back to edit', 'draft-edit')}${btn('Confirm & Save', 'draft-save', '', 'primary')}</div></div>`
    );
  if (page === 'seats') {
    const x = avail.screening;
    return (
      heading(
        'Choose your seats',
        `${e(x.title)} · ${date(x.starts_at)} · ${duration(x.starts_at, x.ends_at)}`,
        btn('Back to movie', 'movie', x.movie_id),
      ) +
      `<div class="split"><section class="panel"><div class="screen">SCREEN</div><div class="seat-grid">${avail.seats.map((a: R) => `<button class="seat ${a.booked ? 'booked' : seats.includes(a.seat_id) ? 'selected' : ''}" data-action="seat" data-id="${a.seat_id}" aria-label="Seat ${a.seat_label}${a.booked ? ' booked' : ''}" aria-pressed="${seats.includes(a.seat_id)}" ${a.booked ? 'disabled' : ''}>${e(a.seat_label)}</button>`).join('')}</div><div class="legend"><span><i class="dot"></i>Available</span><span><i class="dot selected"></i>Selected</span><span><i class="dot booked"></i>Booked</span></div></section><section class="panel"><h2>Your selection</h2><p>${seats.length ? seats.map(label).join(', ') : 'Choose your seats.'}</p><p>${seats.length} ticket(s) × ${money(x.ticket_price)}</p><div class="row total"><span>Total</span>${money(seats.length * x.ticket_price)}</div>${seats.length ? btn('Review booking', 'review', '', 'primary') : ''}<div class="notice">Seats are checked again at payment. Selecting does not reserve them.</div></section></div>`
    );
  }
  if (page === 'review')
    return (
      heading(
        'Review your booking',
        'Confirm the screening, seats and price.',
        btn('Back to seats', 'nav', 'seats'),
      ) +
      `<div class="split"><section class="panel"><h2>${e(q.screening.title)}</h2><p>${date(q.screening.starts_at)} · ${duration(q.screening.starts_at, q.screening.ends_at)}</p><p>Auditorium 1 · Seats ${seats.map(label).join(', ')}</p><p>${seats.length} tickets × ${money(q.screening.ticket_price)}</p></section><section class="panel"><h2>Simulated payment</h2><p class="muted">No real money is charged.</p><div class="row total"><span>Total</span>${money(q.total)}</div>${btn('Confirm & pay ' + money(q.total), 'pay', '', 'primary')}</section></div>`
    );
  if (page === 'confirmed')
    return (
      heading('Booking confirmed', 'Your seats and simulated payment are recorded.') +
      `<section style="max-width:700px">${ticket(s.confirmed)}<div class="actions" style="margin-top:20px">${btn('My tickets', 'nav', 'tickets', 'primary')}${btn('Back to movies', 'nav', 'movies')}</div></section>`
    );
  if (page === 'tickets')
    return (
      heading(
        'My tickets',
        'Your confirmed bookings and admission history.',
        `<div class="actions">${btn('Upcoming', 'ticket-tab', 'upcoming', ticketTab === 'upcoming' ? 'primary' : '')}${btn('Past / admitted', 'ticket-tab', 'past', ticketTab === 'past' ? 'primary' : '')}</div>`,
      ) +
      `<div class="grid">${
        list('bookings')
          .filter((b) =>
            ticketTab === 'upcoming'
              ? new Date(b.ends_at_snapshot).getTime() > Date.now() && !b.admitted_at
              : new Date(b.ends_at_snapshot).getTime() <= Date.now() || b.admitted_at,
          )
          .map(
            (b) =>
              `<article class="panel"><div class="reference">${e(b.reference)}</div><p>${tag(b.admitted_at ? 'Admitted' : new Date(b.ends_at_snapshot).getTime() < Date.now() ? 'Past screening' : 'Confirmed')}</p><h2>${e(b.title_snapshot)}</h2><p>${date(b.starts_at_snapshot)}<br>${duration(b.starts_at_snapshot, b.ends_at_snapshot)}</p><p>Seats ${e(b.seat_labels)}</p>${btn('View ticket', 'ticket', b.booking_id)}</article>`,
          )
          .join('') || '<p>You have no tickets yet.</p>'
      }</div>`
    );
  if (page === 'catalog')
    return (
      heading(
        'Movie catalog',
        'Manage movie records and availability.',
        btn('Add movie', 'movie-edit', '', 'primary'),
      ) +
      `<input id="search" class="search" aria-label="Search movies" placeholder="Search movies…" value="${e(query)}" style="margin-bottom:20px"><section class="panel">${table(
        ['Movie', 'Genre', 'Runtime', 'Status', 'Actions'],
        list('movies')
          .filter((m) => m.title.toLowerCase().includes(query.toLowerCase()))
          .map(
            (m) =>
              `<tr><td>${e(m.title)}</td><td>${e(m.genre)}</td><td>${m.runtime_minutes} min</td><td>${tag(m.active ? 'ACTIVE' : 'INACTIVE')}</td><td>${btn('Edit', 'movie-edit', m.movie_id)} ${btn(m.active ? 'Deactivate' : 'Activate', 'movie-toggle', m.movie_id)}</td></tr>`,
          ),
      )}</section>`
    );
  if (page === 'showtimes')
    return (
      heading(
        'Showtime scheduling',
        'One auditorium. Overlapping screenings are blocked.',
        btn('Add showtime', 'show-edit', '', 'primary'),
      ) +
      `<section class="panel">${table(
        ['Movie', 'Date', 'Time', 'Price', 'Seats left', 'Status', ''],
        list('screenings').map(
          (x) =>
            `<tr><td>${e(x.title)}</td><td>${date(x.starts_at)}</td><td>${duration(x.starts_at, x.ends_at)}</td><td>${money(x.ticket_price)}</td><td>${x.remaining}</td><td>${tag(x.active ? 'ACTIVE' : 'INACTIVE')}</td><td>${btn('Edit', 'show-edit', x.screening_id)}</td></tr>`,
        ),
      )}<div class="notice">Booked screenings cannot be edited or deactivated. Tickets preserve their original details.</div></section>`
    );
  if (page === 'admission')
    return (
      heading('Verify admission', 'Find the booking reference before admitting a customer.') +
      `<section class="panel"><form id="verify">${field('Booking reference', 'reference', 'text', verified?.reference || '')}<button class="primary" type="submit">Find ticket</button></form></section>${verified ? `<section class="panel" style="margin-top:23px">${ticket(verified)}<div class="actions" style="margin-top:20px">${verified.admitted_at ? tag('Already admitted') : btn('Mark admitted', 'admit', verified.booking_id, 'primary')}</div></section>` : ''}`
    );
  if (page === 'users') return accountView();
  if (page === 'audit')
    return (
      heading('Audit trail', 'Permanent, read-only records of sensitive actions.') +
      `<section class="panel">${table(
        ['Time', 'User', 'Action', 'Record'],
        list('audits').map(
          (x) =>
            `<tr><td>${date(x.occurred_at)} ${time(x.occurred_at)}</td><td>${e(x.display_name)}</td><td>${e(x.action.replaceAll('_', ' '))}</td><td>${e(x.entity)} #${e(x.record_id)}</td></tr>`,
        ),
      )}</section>`
    );
  if (page === 'reports')
    return (
      `<div class="actions report-tabs">${btn('Detailed reports', 'report-view', 'details', reportView === 'details' ? 'primary' : '')}${btn('Sales Summary', 'report-view', 'summary', reportView === 'summary' ? 'primary' : '')}</div>` +
      (reportView === 'summary'
        ? salesView()
        : heading(
            'Booking & sales reports',
            'Sales use booking dates; capacity exceptions use screening dates.',
            btn('Export detailed CSV', 'export'),
          ) +
          `<section class="panel"><form id="report" class="actions">${field('From', 'from', 'date', reports.from)}${field('To', 'to', 'date', reports.to)}<button class="primary" type="submit">Apply dates</button></form></section><div class="stats" style="margin-top:23px"><div class="panel stat">Tickets sold<b>${(reports.summary || []).reduce((n: number, x: R) => n + Number(x.tickets), 0)}</b></div><div class="panel stat">Simulated sales<b>${money((reports.summary || []).reduce((n: number, x: R) => n + Number(x.sales), 0))}</b></div><div class="panel stat">Nearly full screenings<b>${reports.exceptions?.length || 0}</b></div></div><section class="panel"><h2>Detailed bookings</h2>${table(
            ['Reference', 'Movie', 'Customer', 'Tickets', 'Sales', 'Booking Time (PHT)'],
            (reports.detailed || []).map(
              (x: R) =>
                `<tr><td class="reference">${e(x.reference)}</td><td>${e(x.title_snapshot)}</td><td>${e(x.display_name)}</td><td>${x.quantity}</td><td>${money(x.total)}</td><td>${bookingTime(x.created_at)}</td></tr>`,
            ),
          )}</section><div class="split" style="margin-top:23px"><section class="panel"><h2>Summary by movie</h2>${table(
            ['Movie', 'Tickets', 'Sales'],
            (reports.summary || []).map(
              (x: R) =>
                `<tr><td>${e(x.title_snapshot)}</td><td>${x.tickets}</td><td>${money(x.sales)}</td></tr>`,
            ),
          )}</section><section class="panel"><h2>Capacity exceptions</h2><p class="muted">Active future screenings with 2 or fewer seats left.</p>${table(
            ['Screening', 'Time', 'Seats left'],
            (reports.exceptions || []).map(
              (x: R) =>
                `<tr><td>${e(x.title)}</td><td>${date(x.starts_at)} ${duration(x.starts_at, x.ends_at)}</td><td>${x.remaining}</td></tr>`,
            ),
          )}</section></div>`)
    );
  if (page === 'mart')
    return (
      heading(
        'Sales data mart',
        'Load ticket facts and reconcile operational totals.',
        btn('Load and reconcile', 'etl', '', 'primary'),
      ) +
      `<section class="panel"><h2>Load history</h2>${table(
        ['Loaded', 'Tickets', 'Sales', 'Reconciled'],
        list('etlRuns').map(
          (x) =>
            `<tr><td>${date(x.started_at)} ${time(x.started_at)}</td><td>${x.ticket_count}</td><td>${money(x.sales_total)}</td><td>${tag(x.reconciled ? 'Reconciled' : 'Failed')}</td></tr>`,
        ),
      )}<div class="notice">Original ticket IDs prevent duplicate facts on repeated loads.</div></section><section class="panel" style="margin-top:23px"><h2>Daily ticket sales</h2>${table(
        ['Date', 'Movie', 'Tickets', 'Sales'],
        (reports.mart || []).map(
          (x: R) =>
            `<tr><td>${e(x.date_key)}</td><td>${e(x.title_snapshot)}</td><td>${x.tickets}</td><td>${money(x.sales)}</td></tr>`,
        ),
      )}${s.demoTools ? btn('Demonstrate rollback', 'rollback') : ''}</section>`
    );
  return '<p>Choose a page.</p>';
}
function moviePage(m: R, preview = false) {
  const screenings = list('screenings')
    .filter(
      (x) =>
        x.movie_id === Number(m.movie_id) &&
        x.active &&
        new Date(x.starts_at).getTime() > Date.now(),
    )
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const dates = [...new Set(screenings.map((x) => dayKey(x.starts_at)))];
  if (!dates.includes(selectedDate)) selectedDate = dates[0] || '';
  return `${preview ? '' : `<div class="movie-back">${btn('← Back to movies', 'nav', 'movies')}</div>`}<div class="movie-layout"><div class="movie-art">${poster(m)}</div><div class="movie-info"><h1>${e(m.title)}</h1><div class="actions"><span class="pill">${e(m.genre)}</span><span class="pill">${e(m.runtime_minutes)} min</span></div><p>${e(m.synopsis)}</p><section class="panel"><h2>Choose a screening</h2><p class="muted">Select a date and showtime to continue.</p>${
    dates.length
      ? `<div class="date-strip">${btn('‹', 'date-scroll', -1, 'date-arrow')}<div class="date-track" aria-label="Screening dates">${dates.map((d) => btn(e(new Date(d + 'T12:00:00+08:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })), 'screen-date', d, d === selectedDate ? 'primary' : '')).join('')}</div>${btn('›', 'date-scroll', 1, 'date-arrow')}</div><h3>${e(new Date(selectedDate + 'T12:00:00+08:00').toLocaleDateString('en-PH', { dateStyle: 'full', timeZone: 'Asia/Manila' }))}</h3>${screenings
          .filter((x) => dayKey(x.starts_at) === selectedDate)
          .map(
            (x) =>
              `<div class="screening-card"><small>SCREENING TIME</small><h2>${duration(x.starts_at, x.ends_at)}</h2><div class="row"><span>${x.remaining} seats available</span><strong>${money(x.ticket_price)} / seat</strong></div>${preview ? '<button class="primary wide" disabled>Choose seats →</button>' : Number(x.remaining) > 0 ? btn('Choose seats →', 'screening', x.screening_id, 'primary wide') : tag('Sold out')}</div>`,
          )
          .join('')}`
      : `<div class="empty">${preview ? 'No screenings yet. Add showtimes after saving this movie.' : 'No available future screenings.'}</div>`
  }</section></div></div>`;
}
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const colors = [
  '#e5bd5c',
  '#69a6ad',
  '#aa9bd2',
  '#679acb',
  '#cb907b',
  '#83ab76',
  '#bc90ad',
  '#8fa9b5',
];
function movieColor(id: any) {
  const n = Number(id) || 0;
  return n >= 1 && n <= colors.length ? colors[n - 1] : `hsl(${(n * 137.508) % 360} 42% 58%)`;
}
function salesView() {
  const daily: R[] = sales.daily || [],
    groups = new Map<string, R>();
  for (const x of daily) {
    const id = String(x.movie_id);
    if (!groups.has(id))
      groups.set(id, { id, title: x.title_snapshot, tickets: 0, revenue: 0, bookings: 0 });
    const g = groups.get(id)!;
    g.tickets += Number(x.tickets);
    g.revenue += Number(x.revenue);
    g.bookings += Number(x.bookings);
  }
  const all = [...groups.values()].sort(
      (a, b) => b.revenue - a.revenue || Number(a.id) - Number(b.id),
    ),
    filtered = movieFilter ? all.filter((x) => x.id === movieFilter) : all,
    top = filtered.slice(0, 5),
    other = filtered.slice(5),
    series: R[] = [
      ...top.map((x) => ({ ...x, color: movieColor(x.id) })),
      ...(other.length ? [{ id: 'others', title: 'Others', color: '#8c96a4' }] : []),
    ];
  const days = new Date(Date.UTC(salesYear, salesMonth, 0)).getUTCDate(),
    bars = Array.from({ length: days }, (_, i) => {
      const rows = daily.filter(
        (x) =>
          Number(String(x.booking_day).slice(-2)) === i + 1 &&
          (!movieFilter || String(x.movie_id) === movieFilter),
      );
      return series.map((g) => ({
        g,
        value: rows
          .filter((x) =>
            g.id === 'others'
              ? other.some((o) => o.id === String(x.movie_id))
              : g.id === String(x.movie_id),
          )
          .reduce((n, x) => n + Number(x.revenue), 0),
      }));
    });
  const max = Math.max(1, ...bars.map((b) => b.reduce((n, x) => n + x.value, 0)));
  const matching = all.filter((x) => x.title.toLowerCase().includes(salesSearch.toLowerCase()));
  salesPage = Math.max(1, Math.min(salesPage, Math.ceil(matching.length / 5) || 1));
  return (
    heading(
      'Sales Summary',
      'Ticket revenue by movie · Booking dates in Philippine time',
      `<label class="field">Year<input id="sales-year" type="number" min="1900" max="9999" value="${salesYear}"></label>`,
    ) +
    `<div class="month-track">${months.map((m, i) => btn(m.slice(0, 3), 'sales-month', i + 1, salesMonth === i + 1 ? 'primary' : '')).join('')}</div><div class="stats">${[
      ['Total revenue', money(all.reduce((n, x) => n + x.revenue, 0))],
      ['Tickets sold', all.reduce((n, x) => n + x.tickets, 0)],
      ['Bookings', all.reduce((n, x) => n + x.bookings, 0)],
    ]
      .map(([a, b]) => `<div class="panel stat">${a}<b>${b}</b></div>`)
      .join(
        '',
      )}</div><section class="panel"><div class="heading"><div><h2>${months[salesMonth - 1]} ${salesYear}</h2><small>Daily ticket revenue · ${movieFilter ? 'Selected movie' : 'Top 5 movies + Others'}</small></div><label class="field">Movies<input id="movie-filter" list="movie-options" placeholder="All movies — type a title" value="${e(all.find((x) => x.id === movieFilter)?.title || '')}"><datalist id="movie-options"><option value="All movies"></option>${all.map((x) => `<option value="${e(x.title)}">#${e(x.id)}</option>`).join('')}</datalist></label></div><div class="chart-legend">${series.map((g) => `<span><i style="background:${g.color}"></i>${e(g.title)}</span>`).join('')}</div>${
      filtered.length
        ? `<div class="chart-scroll"><div class="chart" role="group" aria-label="Daily ticket revenue for ${months[salesMonth - 1]} ${salesYear}"><div class="chart-y">Revenue (₱)<br>${money(max)}<br>↑</div>${bars
            .map(
              (b, i) =>
                `<div class="chart-day"><div class="bar-stack">${b
                  .slice()
                  .reverse()
                  .map((x) =>
                    x.value
                      ? `<button class="chart-segment" style="height:${(x.value / max) * 220}px;background:${x.g.color}" aria-label="${i + 1} ${months[salesMonth - 1]}, ${e(x.g.title)}: ${money(x.value)}" data-action="chart-detail" data-id="${e(JSON.stringify({ day: i + 1, title: x.g.title, value: x.value }))}" title="${i + 1} ${months[salesMonth - 1]} · ${e(x.g.title)} · ${money(x.value)}"></button>`
                      : '',
                  )
                  .join('')}</div><small>${i + 1}</small></div>`,
            )
            .join(
              '',
            )}</div></div><p class="muted chart-caption">Booking day (PHT) · Hover or tap a segment for revenue details.</p>`
        : '<div class="empty">No sales for this month or movie.</div>'
    }${other.length ? '<p class="muted">Remaining movies are grouped as Others. Use the movie filter to view a specific title.</p>' : ''}</section><section class="panel sales-table"><div class="heading"><h2>Revenue by movie</h2><input id="sales-search" class="search" placeholder="Search movie titles…" aria-label="Search sales table" value="${e(salesSearch)}"></div>${table(
      ['Movie', 'Tickets sold', 'Revenue'],
      matching
        .slice((salesPage - 1) * 5, salesPage * 5)
        .map(
          (x) => `<tr><td>${e(x.title)}</td><td>${x.tickets}</td><td>${money(x.revenue)}</td></tr>`,
        ),
    )}<div class="row pagination"><small>Showing ${matching.length ? (salesPage - 1) * 5 + 1 : 0}–${Math.min(salesPage * 5, matching.length)} of ${matching.length} movies</small><div class="actions">${salesPage > 1 ? btn('Previous', 'sales-page', salesPage - 1) : ''}<span>Page ${salesPage}</span>${salesPage * 5 < matching.length ? btn('Next', 'sales-page', salesPage + 1) : ''}</div></div></section>`
  );
}
function movieForm(m?: R) {
  form(
    m ? 'Edit movie' : 'Add movie',
    'movie',
    `${m?.movie_id ? `<input type="hidden" name="movie_id" value="${m.movie_id}">` : ''}${field('Title', 'title', 'text', m?.title)}<div class="form-grid">${field('Genre', 'genre', 'text', m?.genre)}${field('Runtime minutes', 'runtime_minutes', 'number', m?.runtime_minutes || 90, 'required min="1" max="600" step="1"')}</div><label class="field">Synopsis<textarea name="synopsis" maxlength="500" required>${e(m?.synopsis)}</textarea></label>${select('Poster', 'poster', [{ id: 'space', name: 'Space illustration' }, { id: 'letter', name: 'Letter illustration' }, { id: 'city', name: 'City illustration' }, ...(m?.poster?.startsWith('https://') ? [{ id: m.poster, name: 'Uploaded poster' }] : [])], 'id', 'name', m?.poster || 'space')}${draftImage ? '<p class="muted">Your selected poster is retained. Choose another file to replace it.</p>' : ''}<label class="field">Upload poster (optional, PNG/JPEG ≤150 KB)<input id="poster-file" type="file" accept="image/png,image/jpeg"></label><p class="muted"><small>The poster is uploaded only after you confirm the preview.</small></p><label><input type="checkbox" name="active" ${m?.active !== false ? 'checked' : ''}> Active</label>`,
    'Preview',
  );
}
function showForm(x?: R) {
  form(
    x ? 'Edit showtime' : 'Add showtime',
    'showtime',
    `${x ? `<input type="hidden" name="screening_id" value="${x.screening_id}">` : ''}${select(
      'Movie',
      'movie_id',
      list('movies').filter((m) => m.active),
      'movie_id',
      'title',
      x?.movie_id,
    )}${field('Start date and time (Asia/Manila)', 'local_start', 'datetime-local', x ? new Date(new Date(x.starts_at).getTime() + 8 * 3600000).toISOString().slice(0, 16) : '')}${field('Ticket price (₱)', 'ticket_price', 'number', x?.ticket_price || 200, 'required min="0.01" max="100000" step="0.01"')}<div class="notice">End time is calculated from the movie runtime.</div><label><input type="checkbox" name="active" ${x?.active !== false ? 'checked' : ''}> Active</label>`,
  );
}
document.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('[data-action]');
  if (!b || b.hasAttribute('disabled')) return;
  const a = b.dataset.action!,
    id = b.dataset.id || '';
  if (a === 'close') {
    close();
    return;
  }
  if (a === 'chart-detail') {
    const x = JSON.parse(id);
    modal(
      'Daily revenue',
      `<h3>${e(x.title)}</h3><p>${x.day} ${months[salesMonth - 1]} ${salesYear}</p><strong>${money(x.value)}</strong>`,
    );
    return;
  }
  if (a === 'print') {
    window.print();
    return;
  }
  if (a === 'ticket-tab') {
    ticketTab = id;
    render();
    return;
  }
  if (a === 'show-password') {
    ev.preventDefault();
    const input = b
      .closest('.password-field')
      ?.querySelector<HTMLInputElement>('input[name=password]');
    if (input) {
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      b.textContent = visible ? 'Hide' : 'Show';
      b.setAttribute('aria-pressed', String(visible));
    }
    return;
  }
  if (a === 'account-filter') {
    if (page === 'users' && accountRoles.some(([r]) => r === id)) {
      accountRole = id;
      updateAccounts();
    }
    return;
  }
  if (a === 'account-direction') {
    if (page === 'users' && ['asc', 'desc'].includes(id)) {
      accountDescending = id === 'desc';
      updateAccounts();
    }
    return;
  }
  if (a === 'date-scroll') {
    document.querySelector('.date-track')?.scrollBy({ left: Number(id) * 240, behavior: 'smooth' });
    return;
  }
  if (a === 'screen-date') {
    selectedDate = id;
    render();
    document
      .querySelector<HTMLElement>('.date-track .primary')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return;
  }
  if (a === 'draft-cancel') {
    draft = null;
    draftImage = '';
    page = 'catalog';
    render();
    return;
  }
  if (a === 'draft-edit') {
    movieForm(draft!);
    return;
  }
  if (a === 'report-view') {
    reportView = id;
    render();
    return;
  }
  if (a === 'sales-page') {
    salesPage = Number(id);
    render();
    return;
  }
  if (a === 'staff-create') {
    form(
      'Create staff account',
      'staff-create',
      field('Full name', 'display_name') +
        field('Email', 'email', 'email') +
        field(
          'Initial password',
          'password',
          'password',
          '',
          'required minlength="8" autocomplete="new-password"',
        ) +
        field(
          'Confirm password',
          'confirm',
          'password',
          '',
          'required minlength="8" autocomplete="new-password"',
        ),
      'Create staff account',
    );
    return;
  }
  if (a === 'auth') {
    mode = id;
    auth();
    return;
  }
  if (a === 'nav') {
    page = id;
    render();
    return;
  }
  if (a === 'movie') {
    focus = Number(id);
    selectedDate = '';
    page = 'movie';
    render();
    return;
  }
  if (a === 'seat') {
    const n = Number(id);
    seats = seats.includes(n) ? seats.filter((x) => x !== n) : [...seats, n].sort((a, b) => a - b);
    render();
    return;
  }
  if (a === 'movie-edit') {
    draft = null;
    draftImage = '';
    movieForm(list('movies').find((x) => x.movie_id === Number(id)));
    return;
  }
  if (a === 'show-edit') {
    showForm(list('screenings').find((x) => x.screening_id === Number(id)));
    return;
  }
  if (a === 'password') {
    form(
      'Reset account password',
      'password',
      `<input type="hidden" name="user_id" value="${id}">${field('New password', 'password', 'password', '', 'required minlength="8" autocomplete="new-password"')}`,
      'Confirm reset',
    );
    return;
  }
  if (a === 'role') {
    form(
      'Change staff role',
      'role',
      `<input type="hidden" name="user_id" value="${id}">${select(
        'Staff role',
        'role',
        [
          { id: 'CINEMA_STAFF', name: 'Cinema Staff' },
          { id: 'ADMINISTRATOR', name: 'Administrator' },
        ],
        'id',
        'name',
      )}`,
    );
    return;
  }
  void run(async () => {
    if (a === 'sales-month') {
      salesMonth = Number(id);
      salesPage = 1;
      sales = await api('/sales-summary?year=' + salesYear + '&month=' + salesMonth);
      render();
      return;
    }
    if (a === 'draft-save' && draft) {
      const payload = { ...draft };
      if (draftImage) {
        payload.image_base64 = draftImage.split(',')[1];
        payload.content_type = draftImage.slice(5, draftImage.indexOf(';'));
      }
      const r = await api('/movies', payload);
      draft = null;
      draftImage = '';
      page = 'catalog';
      await load();
      toast(r.message);
      return;
    }
    if (a === 'logout') {
      await api('/logout', {});
      s = {};
      csrf = '';
      draft = null;
      draftImage = '';
      accountSearch = '';
      accountRole = 'ALL';
      accountSort = 'name';
      accountDescending = false;
      close();
      auth();
      return;
    }
    if (a === 'screening') {
      avail = await api('/screenings/' + id);
      seats = [];
      page = 'seats';
      render();
      return;
    }
    if (a === 'review') {
      q = await api('/quote', { screening_id: avail.screening.screening_id, seats });
      operation = crypto.randomUUID();
      page = 'review';
      render();
      return;
    }
    if (a === 'pay') {
      try {
        const r = await api('/bookings', {
          screening_id: q.screening.screening_id,
          seats,
          signature: q.signature,
          operation_key: operation,
        });
        await load();
        s.confirmed =
          list('bookings').find((x) => x.booking_id === r.booking.booking_id) || r.booking;
        page = 'confirmed';
        render();
        toast(r.message);
      } catch (err) {
        avail = await api('/screenings/' + q.screening.screening_id);
        seats = seats.filter((n) => !avail.seats.find((x: R) => x.seat_id === n)?.booked);
        page = 'seats';
        render();
        throw err;
      }
      return;
    }
    if (a === 'ticket') {
      const x = list('bookings').find((x) => x.booking_id === Number(id));
      modal(
        'Your ticket',
        ticket(x!) +
          `<div class="actions">${btn('Print ticket', 'print')}${btn('Close', 'close')}</div>`,
      );
      return;
    }
    if (a === 'movie-toggle') {
      const m = list('movies').find((x) => x.movie_id === Number(id))!;
      await api('/movies', { ...m, active: !m.active });
      await load();
      toast('Movie updated');
      return;
    }
    if (a === 'status') {
      const u = list('users').find((x) => x.user_id === Number(id))!;
      await api('/users', {
        user_id: Number(id),
        action: a,
        status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      await load();
      toast('Account updated');
      return;
    }
    if (a === 'admit') {
      await api('/admit', { booking_id: Number(id) });
      verified = (await api('/verify', { reference: verified!.reference })).booking;
      render();
      toast('Admission recorded');
      return;
    }
    if (a === 'etl') {
      const r = await api('/etl', {});
      await load();
      toast(r.message);
      return;
    }
    if (a === 'rollback') {
      const r = await api('/demo/rollback', {});
      modal(
        'Rollback demonstration',
        `<div class="notice">${e(r.message)}</div><p>Movie count before: ${r.before}</p><p>Movie count after: ${r.after}</p><p>${r.verified ? 'Rollback verified' : 'Verification failed'}</p>`,
      );
      return;
    }
    if (a === 'export') {
      const cols = [
        'reference',
        'title_snapshot',
        'display_name',
        'quantity',
        'total',
        'created_at',
      ];
      const cell = (v: any) =>
        '"' + String(/^[=+@-]/.test(String(v)) ? "'" + v : v).replaceAll('"', '""') + '"';
      const csv = [
        ['Reference', 'Movie', 'Customer', 'Tickets', 'Sales', 'Booking Time (PHT)'].join(','),
        ...reports.detailed.map((r: R) =>
          cols.map((c) => cell(c === 'created_at' ? bookingTime(r[c]) : r[c])).join(','),
        ),
      ].join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'obrero-cinema-bookings.csv';
      link.click();
      URL.revokeObjectURL(url);
    }
  });
});
document.addEventListener('submit', (ev) => {
  const f = ev.target as HTMLFormElement;
  if (!f.id) return;
  ev.preventDefault();
  void run(async () => {
    const d: R = Object.fromEntries(new FormData(f));
    f.querySelectorAll<HTMLInputElement>('[type=checkbox]').forEach((x) => (d[x.name] = x.checked));
    if (f.id === 'auth') {
      try {
        if (mode === 'login') {
          csrf = (await api('/login', d)).csrf;
          const me = await api('/me');
          s.user = me.user;
          page = nav[me.user.role][0][0];
          await load();
        } else {
          if (d.password !== d.confirm) throw Error('Passwords do not match');
          d.role = 'CUSTOMER';
          const r = await api('/register', d);
          mode = 'login';
          auth();
          toast(r.message);
        }
      } catch (err) {
        auth((err as Error).message);
      }
      return;
    }
    if (f.id === 'staff-create') {
      if (d.password !== d.confirm) throw Error('Passwords do not match');
      const r = await api('/staff', { ...d, role: 'CINEMA_STAFF' });
      close();
      await load();
      toast(r.message);
      return;
    }
    if (f.id === 'movie') {
      const file = document.querySelector<HTMLInputElement>('#poster-file')?.files?.[0];
      if (file) {
        if (file.size > 150000 || !['image/png', 'image/jpeg'].includes(file.type))
          throw Error('Choose a PNG/JPEG of at most 150 KB');
        draftImage = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      }
      draft = d;
      selectedDate = '';
      close();
      page = 'movie-preview';
      render();
      return;
    }
    if (f.id === 'showtime') {
      d.starts_at = d.local_start + ':00+08:00';
      delete d.local_start;
      const r = await api('/screenings', d);
      close();
      await load();
      toast(r.message);
      return;
    }
    if (f.id === 'verify') {
      verified = (await api('/verify', d)).booking;
      render();
      return;
    }
    if (f.id === 'profile') {
      const r = await api('/profile', d);
      await load();
      toast(r.message);
      return;
    }
    if (['password', 'role'].includes(f.id)) {
      const r = await api('/users', { ...d, action: f.id });
      close();
      await load();
      toast(r.message);
      return;
    }
    if (f.id === 'report') {
      from = d.from;
      to = d.to;
      reports = await api('/reports?' + new URLSearchParams(d));
      render();
    }
  });
});
document.addEventListener('input', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.id === 'account-search') {
    accountSearch = t.value;
    updateAccounts();
    return;
  }
  if (t.id === 'search') {
    query = t.value;
    const pos = t.selectionStart;
    render();
    const input = document.querySelector<HTMLInputElement>('#search');
    input?.focus();
    if (pos !== null) input?.setSelectionRange(pos, pos);
  }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') close();
});
async function start() {
  app.innerHTML = '<div class="loader">Loading Obrero Cinema…</div>';
  try {
    const me = await api('/me');
    csrf = me.csrf;
    s.user = me.user;
    page = nav[me.user.role][0][0];
    await load();
  } catch {
    auth();
  }
}
void start();

document.addEventListener('change', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.id === 'account-sort') {
    if (['name', 'role', 'status'].includes(t.value)) {
      accountSort = t.value;
      updateAccounts();
    }
    return;
  }
  if (t.id === 'sales-year') {
    const y = Number(t.value);
    if (!Number.isInteger(y) || y < 1900 || y > 9999) {
      toast('Choose a year from 1900 to 9999', true);
      return;
    }
    void run(async () => {
      salesYear = y;
      salesPage = 1;
      sales = await api('/sales-summary?year=' + salesYear + '&month=' + salesMonth);
      render();
    });
  }
  if (t.id === 'movie-filter') {
    const title = t.value;
    const matches = (sales.daily || []).filter((x: R) => x.title_snapshot === title);
    movieFilter = matches.length ? String(matches[0].movie_id) : '';
    render();
  }
});
document.addEventListener('input', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.id === 'sales-search') {
    salesSearch = t.value;
    salesPage = 1;
    const pos = t.selectionStart;
    render();
    const el = document.querySelector<HTMLInputElement>('#sales-search');
    el?.focus();
    if (pos !== null) el?.setSelectionRange(pos, pos);
  }
});
