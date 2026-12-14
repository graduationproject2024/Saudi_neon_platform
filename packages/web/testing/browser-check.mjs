import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

function requiredEnvironment(name) {
  const value = process.env[name];
  if (!value) throw new Error('Set ' + name + ' for a local synthetic browser run');
  return value;
}

const runtime = resolve(requiredEnvironment('SFMS_BROWSER_ARTIFACTS'));
const chromePath = resolve(requiredEnvironment('SFMS_REVIEW_CHROME'));
await access(chromePath);
const accounts = JSON.parse(await readFile(resolve(requiredEnvironment('SFMS_SANDBOX_CREDENTIALS')), 'utf8'));
await mkdir(runtime, { recursive: true });
const profile = await mkdtemp(join(runtime, 'chromium-profile-'));
const executable = spawn(chromePath, [
  '--headless=new', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
  '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--disable-component-update', '--disable-sync', '--metrics-recording-only',
  '--user-data-dir=' + profile, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore', windowsHide: true });

let browser;
function claim(account) {
  const entry = accounts.find(candidate => candidate.email.startsWith(account + '@'));
  assert(entry, 'Missing sandbox account ' + account);
  return { email: entry.email, password: entry.password };
}

async function poll(operation, description, timeout = 32_000) {
  const until = Date.now() + timeout;
  let last = 'not ready';
  while (Date.now() < until) {
    try {
      const result = await operation();
      if (result) return result;
    } catch (error) {
      last = error.message;
    }
    await pause(160);
  }
  throw new Error(description + ' did not finish (' + last + ')');
}

function attach(target) {
  return new Promise((resolveAttach, reject) => {
    const socket = new WebSocket(target);
    const pending = new Map();
    let sequence = 0;
    socket.addEventListener('error', () => reject(new Error('Chrome DevTools connection failed')));
    socket.addEventListener('message', event => {
      const response = JSON.parse(event.data);
      if (!response.id) return;
      const waiter = pending.get(response.id);
      pending.delete(response.id);
      if (!waiter) return;
      if (response.error) waiter.reject(new Error(response.error.message));
      else waiter.resolve(response.result);
    });
    socket.addEventListener('open', () => resolveAttach({
      close: () => socket.close(),
      send(method, params = {}) {
        const id = ++sequence;
        return new Promise((accept, rejectSend) => {
          pending.set(id, { resolve: accept, reject: rejectSend });
          socket.send(JSON.stringify({ id, method, params }));
        });
      },
    }));
  });
}

async function evaluate(fn, ...args) {
  const expression = '(' + fn.toString() + ')(...(' + JSON.stringify(args) + '))';
  const evaluation = await browser.send('Runtime.evaluate', { expression, returnByValue: true });
  if (evaluation.exceptionDetails) throw new Error('Browser action evaluation failed');
  return evaluation.result.value;
}

function check(fn, description, ...args) {
  return poll(() => evaluate(fn, ...args), description);
}

async function page(url) {
  await browser.send('Page.navigate', { url });
  await check(expected => location.href.startsWith(expected) && document.readyState !== 'loading'
    && Boolean(document.querySelector('h1')), 'Navigation to ' + url, url);
}

async function click(text, near = 'body') {
  await check((label, scope) => {
    const container = document.querySelector(scope);
    if (!container) return false;
    const element = [...container.querySelectorAll('button, a, summary')]
      .find(candidate => candidate.textContent.trim() === label && !candidate.disabled);
    if (!element) return false;
    element.click();
    return true;
  }, 'Control "' + text + '"', text, near);
}

async function submit(selector, values) {
  await check((query, fields) => {
    const form = document.querySelector(query);
    if (!form) return false;
    for (const [key, value] of Object.entries(fields)) {
      const input = form.elements.namedItem(key);
      if (!input) return false;
      const kind = input instanceof HTMLSelectElement ? HTMLSelectElement
        : input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(kind.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const button = form.querySelector('button[type=submit]');
    if (!button || button.disabled || !form.checkValidity()) return false;
    button.click();
    return true;
  }, 'Submit form ' + selector, selector, values);
}

async function heading(expected) {
  await check(text => document.querySelector('h1')?.textContent.trim() === text,
    'Heading "' + expected + '"', expected);
}

async function visible(text) {
  await check(needle => document.body.innerText.includes(needle), 'Visible text "' + text + '"', text);
}

async function verifyDirection(direction, language) {
  await check((dir, lang) => document.documentElement.dir === dir && document.documentElement.lang === lang,
    direction + ' document language', direction, language);
}

async function geometry(name) {
  await check(() => getComputedStyle(document.body).marginInlineStart === '0px'
    && getComputedStyle(document.querySelector('.topbar')).display === 'flex', 'Workspace stylesheet');
  const size = await evaluate(() => ({
    viewport: innerWidth,
    scroll: document.documentElement.scrollWidth,
    main: Math.round(document.querySelector('main').getBoundingClientRect().width),
    unlabeled: [...document.querySelectorAll('input:not([type=hidden]),textarea,select')]
      .filter(input => input.labels.length === 0).length,
  }));
  assert(size.viewport >= size.scroll, name + ' has horizontal overflow');
  assert.equal(size.unlabeled, 0, name + ' has unlabeled inputs');
  console.log(name + ' viewport=' + size.viewport + ' scroll=' + size.scroll + ' main=' + size.main);
}

async function shot(filename) {
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(resolve(runtime, filename), Buffer.from(data, 'base64'));
}

try {
  const port = await poll(async () => {
    if (executable.exitCode !== null) throw new Error('Chrome process stopped before startup');
    return Number((await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
  }, 'Chrome DevTools port', 10_000);
  const debuggerURL = 'http://127.0.0.1:' + port;
  const targets = await (await fetch(debuggerURL + '/json/list')).json();
  browser = await attach(targets.find(item => item.type === 'page').webSocketDebuggerUrl);
  await browser.send('Page.enable');
  await browser.send('Runtime.enable');
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  console.log('Browser: ' + await evaluate(() => navigator.userAgent.match(/(?:Headless)?Chrome\/[^ ]+/)?.[0]));

  await page('http://127.0.0.1:4110/');
  await heading('تسجيل الدخول');
  await verifyDirection('rtl', 'ar');
  await submit('.sign-in-form', claim('sales'));
  await heading('مشاريع المصنع');
  await geometry('Factory desktop Arabic');
  await shot('factory-ar-desktop.png');
  await click('English');
  await heading('Factory projects');
  await verifyDirection('ltr', 'en');
  await geometry('Factory desktop English');
  await shot('factory-en-desktop.png');
  await submit('#create form', {name: 'Browser Verification Signage', subproject: 'Jeddah Test Branch', product: 'Synthetic Browser Sign'});
  await heading('Synthetic Browser Sign');
  await visible('SN-');
  await click('Start stage');
  await visible('In progress');
  await click('Complete stage');
  await visible('Register the RFQ reference');
  await submit('form:has(input[value="record_rfq"])', {reference: 'RFQ-BROWSER-01', description: 'Synthetic fabrication scope entered through the production UI.'});
  await visible('RFQ-BROWSER-01');
  await click('Complete stage');
  await visible('Design');
  await check(() => [...document.querySelectorAll('.panel-header h2')].some(h => h.textContent === 'Design'), 'Design stage is current');
  console.log('Factory created a project and advanced a product after RFQ evidence; missing RFQ was rejected.');

  await browser.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true, screenWidth: 390, screenHeight: 844 });
  await browser.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await click('العربية');
  await verifyDirection('rtl', 'ar');
  await geometry('Factory product mobile Arabic');
  await shot('factory-product-ar-mobile.png');
  await page('http://127.0.0.1:4110/');
  await heading('مشاريع المصنع');
  await geometry('Factory register mobile Arabic');
  assert(await evaluate(() => [...document.querySelectorAll('.project-identity .identifier')].every(code => {
    const bounds = code.getBoundingClientRect();
    const container = code.parentElement.getBoundingClientRect();
    return code.dir === 'ltr' && getComputedStyle(code).whiteSpace === 'nowrap'
      && bounds.left >= container.left && bounds.right <= container.right;
  })), 'RTL project identifiers must stay isolated and intact');
  await shot('factory-ar-mobile.png');

  await page('http://127.0.0.1:4111/');
  await heading('تسجيل الدخول');
  await submit('.sign-in-form', claim('sales'));
  await check(() => Boolean(document.querySelector('.message-error[role=alert]')), 'Access center denied a sales account');
  await submit('.sign-in-form', claim('security'));
  await heading('التحكم بالصلاحيات');
  await verifyDirection('rtl', 'ar');
  await geometry('Access center mobile Arabic');
  await shot('access-ar-mobile.png');
  await click('English');
  await heading('Access control');
  await verifyDirection('ltr', 'en');
  assert(await evaluate(() => [...document.querySelectorAll('select[name=projectId] option')]
    .every(option => !/^(.+) \(\1\)$/.test(option.textContent.trim()))),
    'Project options must omit a duplicate code');
  await geometry('Access center mobile English');
  await shot('access-en-mobile.png');
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await geometry('Access center desktop English');
  await shot('access-en-desktop.png');

  const designer = '10000000-0000-4000-8000-000000000002';
  const project = '20000000-0000-4000-8000-000000000003';
  const simulationForm = 'form:has(select[name="category"])';
  const membershipForm = '#memberships form';
  const scope = {userId: designer, projectId: project, action: 'view', category: 'project'};
  await submit(simulationForm, scope);
  await visible('The account has no membership in this project.');
  await submit(membershipForm, {userId: designer, projectId: project, operation: 'grant'});
  await visible('Project membership updated.');
  await visible('Project membership granted');
  await submit(simulationForm, scope);
  await visible('An applicable grant permits this request.');
  await submit(membershipForm, {userId: designer, projectId: project, operation: 'revoke'});
  await visible('Project membership revoked');
  assert(await evaluate(selector => {
    const form = document.querySelector(selector);
    return Boolean(form && !form.querySelector('[role=status]'));
  }, simulationForm), 'A membership change must clear a previous simulator decision');
  await submit(simulationForm, scope);
  await visible('The account has no membership in this project.');
  await shot('access-en-desktop-audit.png');
  console.log('Access control denied sales login, verified security login, and cleared the simulator decision on revocation. A fresh simulation denied access, and both membership changes appeared in the audit.');

  await click('Sign out');
  await heading('Sign in');
  await page('http://127.0.0.1:4110/');
  await heading('مشاريع المصنع');
  console.log('Signing out of the access center left the protected factory session active.');
} finally {
  browser?.close();
  executable.kill();
}
