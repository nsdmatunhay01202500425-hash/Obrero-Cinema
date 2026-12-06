// Regression checks for the account toolbar and non-submit password toggle.
const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict'),
  ts = require('typescript');
let src = fs
  .readFileSync('src/main.ts', 'utf8')
  .replace("import './style.css';", '')
  .replace('void start();', '');
src +=
  '\n globalThis.fixture={filter:filterAccounts,button:btn,registration:()=>{mode="customer";auth();return app.innerHTML;},accounts:(users)=>{s={users};return accountView();}};';
const handlers = {},
  root = {},
  input = { type: 'password' };
const sandbox = {
  document: {
    body: {},
    querySelector: () => root,
    addEventListener: (event, handler) => {
      (handlers[event] ??= []).push(handler);
    },
  },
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
const users = [
  {
    user_id: 1,
    display_name: 'Zoe',
    email: 'zoe@example.test',
    role: 'CUSTOMER',
    status: 'ACTIVE',
  },
  {
    user_id: 2,
    display_name: 'Alice',
    email: 'admin@example.test',
    role: 'ADMINISTRATOR',
    status: 'ACTIVE',
  },
  {
    user_id: 3,
    display_name: 'Bob',
    email: 'staff@example.test',
    role: 'CINEMA_STAFF',
    status: 'INACTIVE',
  },
  {
    user_id: 4,
    display_name: 'Alina',
    email: 'alina@example.test',
    role: 'CUSTOMER',
    status: 'INACTIVE',
  },
];
const f = sandbox.fixture,
  ids = (...args) => Array.from(f.filter(users, ...args), (u) => u.user_id);
assert.deepEqual(ids('', 'ALL', 'name', false), [2, 4, 3, 1]);
assert.deepEqual(ids('', 'CUSTOMER', 'name', true), [1, 4]);
assert.deepEqual(ids(' STAFF@ ', 'ALL', 'name', false), [3]);
assert.deepEqual(ids('Alice', 'CUSTOMER', 'name', false), []);
assert.deepEqual(ids('', 'ALL', 'status', true), [4, 3, 2, 1]);
assert.deepEqual(ids('', 'ALL', 'role', false), [2, 3, 4, 1]);
assert.equal(users[0].user_id, 1);
const html = f.accounts(users);
assert(html.includes('Search by name or email'));
assert(html.includes('Administrators'));
assert(html.includes('Showing 4 of 4 accounts'));
assert(html.includes('Reset password'));
assert(f.button('Cancel', 'close').includes('type="button"'));
const auth = f.registration();
assert(auth.includes('type="button" class="password-toggle"'));
assert(auth.includes('type="submit">Create account'));
let prevented = false;
const toggle = {
  dataset: { action: 'show-password' },
  hasAttribute: () => false,
  closest: () => ({ querySelector: () => input }),
  setAttribute: (key, val) => {
    toggle[key] = val;
  },
};
const event = {
  target: { closest: () => toggle },
  preventDefault: () => {
    prevented = true;
  },
};
handlers.click[0](event);
assert(prevented);
assert.equal(input.type, 'text');
assert.equal(toggle.textContent, 'Hide');
assert.equal(toggle['aria-pressed'], 'true');
handlers.click[0](event);
assert.equal(input.type, 'password');
assert.equal(toggle.textContent, 'Show');
console.log(
  'PASS: account search, combined role filters, sorting, unchanged input rows, and non-submit password toggle',
);
