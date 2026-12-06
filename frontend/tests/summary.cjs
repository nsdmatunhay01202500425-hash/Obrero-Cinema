// Exercise the report renderer with many movies without browser/server dependencies.
const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict'),
  ts = require('typescript');
let src = fs
  .readFileSync('src/main.ts', 'utf8')
  .replace("import './style.css';", '')
  .replace('void start();', '');
src +=
  '\n globalThis.fixture={render:(rows,filter="",search="",p=1)=>{sales={daily:rows};salesYear=2026;salesMonth=12;movieFilter=filter;salesSearch=search;salesPage=p;return salesView();},color:movieColor};';
const sandbox = {
  document: { querySelector: () => ({}), addEventListener: () => {} },
  crypto: { randomUUID: () => 'test-key' },
  Intl,
  Date,
  Map,
  Set,
  console,
};
vm.runInNewContext(
  ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText,
  sandbox,
);
const rows = Array.from({ length: 18 }, (_, i) => ({
  movie_id: i + 1,
  title_snapshot: 'Movie ' + (i + 1),
  booking_day: '2026-12-04',
  tickets: 18 - i,
  revenue: (18 - i) * 200,
  bookings: 1,
}));
const render = sandbox.fixture.render;
let html = render(rows);
assert.equal((html.match(/<span><i style=/g) || []).length, 6, 'Only top five + Others in legend');
assert(html.includes('Showing 1–5 of 18 movies'));
assert(html.includes('₱34,200.00'), 'Monthly totals include every movie, not only top five');
html = render(rows, '18');
assert(html.includes('Selected movie'));
assert(!html.includes('>Others</span>'));
assert(html.includes('₱200.00'));
html = render(rows, '', '', 4);
assert(html.includes('Showing 16–18 of 18 movies'));
html = render(rows, '', 'Movie 18');
assert(html.includes('Showing 1–1 of 1 movies'));
html = render([]);
assert(html.includes('No sales for this month or movie.'));
assert(html.includes('Showing 0–0 of 0 movies'));
const color = sandbox.fixture.color(18);
render(rows.slice().reverse());
assert.equal(sandbox.fixture.color(18), color);
console.log(
  'PASS: top-five grouping, totals, movie filter, pagination, search, empty month and stable colors',
);
