import { App } from '@capacitor/app';
import { CapacitorHttp } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import logoWhite from '../public/logo-light.svg'; // #fff wordmark, for the landscape
import { pageUnderStatusBar } from '../src/native/appBoot';
import { AUTH_GATE_NAMES, canSignInInApp, type AuthGate } from '../src/native/authGate';
import { AUTH_PROXY_DOCS_URL, CLIENT_CERT_DOCS_URL } from '../src/native/links';
import {
  certificateTargetFor,
  probeDemo,
  probeServer,
  type ClientCertDemand,
  type ProbeFailure,
  type ProbeGet,
} from '../src/native/serverAddress';
import { TrekShell, type ClientCertificateFailure } from '../src/native/trekShell';
import { directionOf, pickLocale, translator } from './i18n';
import { WELCOME_CAMERA, cameraForPlan, startScenery, type Camera, type Scenery } from './scenery';
import './shell.css';

/**
 * The only pages the app ships itself. They welcome someone on first start, ask
 * for the TREK server they open in their browser, and stand in when a
 * remembered server cannot be reached. Every screen stands on the same
 * landscape (scenery.ts), each with its own camera on it. Everything past
 * them is the UI the chosen server delivers.
 */

const locale = pickLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
const t = translator(locale);
document.documentElement.lang = locale;
document.documentElement.dir = directionOf(locale);

const root = document.getElementById('shell')!;
const PROBE_TIMEOUT_MS = 8000;

/** JSON bodies arrive as text from the app's own request; everything else stays text. */
function parseBody(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

// Native HTTP rather than fetch: the probe goes to a server of the user's
// choosing, which has no reason to answer this page's origin with CORS. The
// app's own request comes first: it shows a stored client certificate and
// reports whether the server asked for one. A web preview has only Capacitor's.
const get: ProbeGet = async (url) => {
  try {
    const response = await TrekShell.requestServer({ url, timeoutMs: PROBE_TIMEOUT_MS });
    return {
      status: response.status,
      data: parseBody(response.data),
      url: response.url,
      headers: response.headers,
      clientCert: { requested: response.certRequested, sent: response.certSent },
    };
  } catch {
    const response = await CapacitorHttp.get({ url, connectTimeout: PROBE_TIMEOUT_MS, readTimeout: PROBE_TIMEOUT_MS });
    return { status: response.status, data: response.data, url: response.url, headers: response.headers };
  }
};

function failureMessage(reason: ProbeFailure): string {
  switch (reason) {
    case 'invalid':
      return t('native.connect.errorInvalid');
    case 'unreachable':
      return t('native.connect.errorUnreachable');
    case 'notTrek':
      return t('native.connect.errorNotTrek');
    case 'authGate':
      return t('native.gate.titleUnknown');
    case 'clientCert':
      return t('native.cert.title');
    case 'tooOld':
      return t('native.connect.errorTooOld');
  }
}

// ── Tiny DOM + haptics helpers ──────────────────────────────────────────────
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const { dataset, ...rest } = props;
  const node = document.createElement(tag);
  Object.assign(node, rest);
  if (dataset) for (const [k, v] of Object.entries(dataset)) node.dataset[k] = v;
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

function icon(path: string, size = 18, className?: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  svg.appendChild(p);
  return svg;
}
const I = {
  back: 'M15 18l-6-6 6-6',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20',
  image:
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  people:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10',
  check: 'M20 6 9 17l-5-5',
  lock: 'M6 11h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3',
  key: 'M7.5 20a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM10.7 12.3 21 2M16 7l3 3M14 9l2 2',
  alert: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM12 7.5v5.5M12 16.5h.01',
  wifiOff:
    'M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2.2-1.6M2 8.8a15 15 0 0 1 4.4-2.8M22 8.8A15 15 0 0 0 11 5M12 20h.01',
  gate: 'M6.5 10h11a2.5 2.5 0 0 1 2.5 2.5v6a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-6A2.5 2.5 0 0 1 6.5 10zM8 10V7a4 4 0 0 1 8 0v3M12 14.5V17',
  update: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  out: 'M7 17 17 7M9 7h8v8',
};

async function tap(style: ImpactStyle = ImpactStyle.Light): Promise<void> {
  try {
    await Haptics.impact({ style });
  } catch {
    /* web / unavailable */
  }
}
async function notify(type: NotificationType): Promise<void> {
  try {
    await Haptics.notification({ type });
  } catch {
    /* web / unavailable */
  }
}

function externalLink(text: string, href: string, className?: string): HTMLAnchorElement {
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', ...(className ? { className } : {}) }, text);
}

// ── Screens ─────────────────────────────────────────────────────────────────
let current: HTMLElement | null = null;

/** The layout with the landscape beside the content: an iPad, an unfolded phone, a phone on its side. */
const wideLayout = matchMedia('(min-width: 900px), (orientation: landscape) and (max-height: 500px)');

/**
 * A screen: the landscape on top (beside, on a wide screen) and the content.
 * The landscape starts drawing once the screen is on the page, from `camera`.
 */
interface Screen {
  node: HTMLElement;
  hero: HTMLElement;
  body: HTMLElement;
  scenery: Scenery | null;
}

type HeroKind = 'welcome' | 'plain' | 'tall';
const FRAME: Record<HeroKind, number> = { welcome: 376, plain: 300, tall: 320 };

function backButton(onBack: () => void): HTMLButtonElement {
  const back = el('button', { type: 'button', className: 'back' }, icon(I.back, 20));
  back.setAttribute('aria-label', t('native.back'));
  back.addEventListener('click', () => {
    void tap();
    onBack();
  });
  return back;
}

function show(
  kind: HeroKind,
  camera: Camera,
  parts: { overlay?: Node[]; content: Node[]; back?: () => void },
  opts: { back?: boolean } = {}
): Screen {
  const hero = el('div', { className: kind === 'plain' ? 'hero' : `hero ${kind}` });
  if (parts.back) hero.append(backButton(parts.back));
  hero.append(...(parts.overlay ?? []));
  const body = el('div', { className: 'body' }, ...parts.content);
  const node = el('div', { className: `scr enter${opts.back ? ' reverse' : ''}` }, hero, body);
  current?.remove();
  root.append(node);
  current = node;
  const scenery = startScenery(hero, { frame: FRAME[kind], camera, haze: kind === 'welcome' && !wideLayout.matches });
  return { node, hero, body, scenery };
}

/** The glass card over the landscape: what this screen is about, an address in large type. */
interface GlassCard {
  node: HTMLElement;
  kicker: HTMLElement;
  glyph: HTMLElement;
  text: HTMLElement;
  /** Shrinks the type until the whole address fits on one line. */
  fit(): void;
}
function glassCard(kicker: string, glyph: string, text: Node[]): GlassCard {
  const kick = el('small', {}, kicker);
  const mark = el('i', {}, icon(glyph, 16));
  const line = el('span', { className: 'url-text', dir: 'ltr' }, ...text);
  const node = el('div', { className: 'card' }, kick, el('div', { className: 'url' }, mark, line));
  return {
    node,
    kicker: kick,
    glyph: mark,
    text: line,
    fit() {
      let size = 22;
      line.style.fontSize = `${size}px`;
      while (size > 13 && line.scrollWidth > line.clientWidth) {
        size -= 1;
        line.style.fontSize = `${size}px`;
      }
    },
  };
}
function setKicker(
  card: GlassCard,
  text: string,
  opts: { busy?: boolean; tone?: 'ok' | 'bad'; glyph?: string } = {}
): void {
  card.kicker.replaceChildren(...(opts.busy ? [el('span', { className: 'spin' })] : []), text);
  card.node.classList.toggle('ok', opts.tone === 'ok');
  card.node.classList.toggle('bad', opts.tone === 'bad');
  if (opts.glyph) card.glyph.replaceChildren(icon(opts.glyph, 16));
}

function notice(text: string): HTMLElement {
  const box = el('div', { className: 'notice', role: 'alert' });
  setNotice(box, text);
  return box;
}
function setNotice(box: HTMLElement, text: string): void {
  box.replaceChildren(...(text ? [el('i', {}, icon(I.alert, 18)), el('span', {}, text)] : []));
}

function shake(field: HTMLElement): void {
  void notify(NotificationType.Error);
  field.classList.remove('bad');
  void field.offsetWidth;
  field.classList.add('bad');
  setTimeout(() => field.classList.remove('bad'), 900);
}

/** A field on a white card: its label above, the input, an optional badge on the card's edge. */
function field(
  label: string,
  input: HTMLInputElement,
  extra: { after?: Node[]; edge?: HTMLElement; below?: Node[] } = {}
): HTMLLabelElement {
  return el(
    'label',
    { className: 'fld' },
    el('span', { className: 'lab' }, label),
    el('span', { className: 'row' }, input, ...(extra.after ?? [])),
    ...(extra.edge ? [extra.edge] : []),
    ...(extra.below ?? [])
  );
}

// ── Welcome ─────────────────────────────────────────────────────────────────
function showWelcome(opts: { back?: boolean } = {}): void {
  const perk = (glyph: string, title: string, sub: string) =>
    el('div', {}, el('i', {}, icon(glyph, 17)), el('span', {}, el('b', {}, title), el('small', {}, sub)));

  const connect = el('button', { type: 'button', className: 'cta' }, t('native.connect.title'));
  connect.addEventListener('click', () => {
    void tap();
    showConnect();
  });

  show(
    'welcome',
    WELCOME_CAMERA,
    {
      overlay: [el('img', { src: logoWhite, alt: 'TREK', className: 'logo' })],
      content: [
        el(
          'div',
          { className: 'pad grow' },
          el('h1', {}, t('native.welcome.title')),
          el('p', { className: 'lead' }, t('native.welcome.lead')),
          el(
            'div',
            { className: 'perks' },
            perk(I.globe, t('native.welcome.routeTitle'), t('native.welcome.routeSub')),
            perk(I.people, t('native.welcome.togetherTitle'), t('native.welcome.togetherSub')),
            perk(I.image, t('native.welcome.photosTitle'), t('native.welcome.photosSub'))
          ),
          el('div', { className: 'push' }),
          el('div', { className: 'btns' }, connect)
        ),
      ],
    },
    opts
  );
}

// ── Connect (address) ───────────────────────────────────────────────────────
/**
 * `recheck`: an app update needs a newer server than the one it remembered, so
 * the address screen comes back once with it filled in, says why and checks it
 * right away. A server that is new enough loads again without another tap.
 */
function showConnect(prefill = '', opts: { back?: boolean; recheck?: boolean } = {}): void {
  const host = el('b', { className: 'ph' }, 'trek.example.com');
  const caret = el('span', { className: 'caret', ariaHidden: 'true' });
  const card = glassCard(t('native.connect.yourTrek'), I.globe, [caret, host]);

  const input = el('input', {
    type: 'url',
    placeholder: t('native.connect.placeholder'),
    value: prefill,
    autocapitalize: 'off',
    spellcheck: false,
  });
  input.setAttribute('inputmode', 'url');
  input.setAttribute('autocomplete', 'url');
  // An address reads left to right in every language, Arabic too.
  input.dir = 'ltr';
  // The on-screen keyboard's return key submits the address; it reads "Go", not a newline.
  input.setAttribute('enterkeyhint', 'go');
  const found = el('span', { className: 'edge on', hidden: true }, icon(I.check, 12), t('native.connect.found'));
  const addressField = field(t('native.connect.addressField'), input, { edge: found });

  const error = notice('');
  const panel = el('div', { className: 'panel', role: 'alert', hidden: true });
  // The check offers a certificate when the proxy asks for one during the
  // handshake. This adds one up front: for someone who knows their proxy wants
  // it, and for a proxy that refuses without asking, which the check cannot tell.
  const addCert = el(
    'button',
    { type: 'button', className: 'side' },
    icon(I.shield, 18),
    el('span', {}, t('native.connect.addCert'))
  );
  const submit = el('button', { type: 'button', className: 'cta' }, t('native.connect.submit'));
  const demo = el('button', { type: 'button', className: 'link' }, t('native.connect.tryDemo'));
  const form = el(
    'form',
    { className: 'pad form', noValidate: true },
    el('h1', { className: 'title' }, t('native.connect.title')),
    el('p', { className: 'sub' }, t(opts.recheck ? 'native.connect.recheckHint' : 'native.connect.hint')),
    addressField,
    error,
    panel,
    addCert
  );

  const screen = show(
    'tall',
    cameraForPlan(1),
    {
      back: () => showWelcome({ back: true }),
      overlay: [card.node],
      content: [form, el('div', { className: 'dock' }, submit, demo)],
    },
    opts
  );
  // The button sits in the dock at the foot of the screen, outside the form; Return in the field submits as well.
  submit.addEventListener('click', () => form.requestSubmit());

  const bare = (v: string) =>
    v
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
  const paintHost = () => {
    const h = bare(input.value);
    host.textContent = h || 'trek.example.com';
    host.classList.toggle('ph', !h);
    if (h) host.after(caret);
    else host.before(caret);
    card.fit();
  };
  const reset = () => {
    setNotice(error, '');
    panel.hidden = true;
    panel.replaceChildren();
    addCert.hidden = false;
    found.hidden = true;
    screen.node.classList.remove('compact');
    setKicker(card, t('native.connect.yourTrek'), { glyph: I.globe });
  };
  input.addEventListener('focus', () => card.node.classList.add('typing'));
  input.addEventListener('blur', () => card.node.classList.remove('typing'));
  input.addEventListener('input', () => {
    paintHost();
    reset();
    submit.textContent = t('native.connect.submit');
  });
  paintHost();

  // What the card says when the check fails, and its mark.
  const KICKER: Partial<Record<ProbeFailure, { labelKey: string; glyph: string }>> = {
    unreachable: { labelKey: 'native.connect.kickerUnreachable', glyph: I.wifiOff },
    notTrek: { labelKey: 'native.connect.kickerNotTrek', glyph: I.alert },
    tooOld: { labelKey: 'native.connect.kickerTooOld', glyph: I.update },
    authGate: { labelKey: 'native.connect.kickerGate', glyph: I.gate },
    clientCert: { labelKey: 'native.connect.kickerCert', glyph: I.key },
  };
  const fail = (reason: ProbeFailure, gate?: AuthGate, server?: string, cert?: ClientCertDemand): void => {
    void notify(NotificationType.Error);
    input.disabled = false;
    submit.disabled = false;
    addCert.disabled = false;
    submit.textContent = t('native.connect.recheck');
    const kicker = KICKER[reason];
    if (kicker) setKicker(card, t(kicker.labelKey), { tone: 'bad', glyph: kicker.glyph });
    if (reason === 'authGate' && gate && server) {
      fillGatePanel(panel, gate, server);
    } else if (reason === 'clientCert' && cert) {
      fillCertPanel(panel, cert, () => form.requestSubmit());
    } else {
      if (reason === 'invalid') shake(addressField);
      setNotice(error, failureMessage(reason));
    }
    // A panel with its own next step stays in view, with the room it needs; the keyboard would cover it.
    const withPanel = !panel.hidden;
    addCert.hidden = withPanel;
    screen.node.classList.toggle('compact', withPanel);
    if (!withPanel) input.focus();
  };

  addCert.addEventListener('click', async () => {
    if (submit.disabled) return; // a check is running
    const target = certificateTargetFor(input.value);
    if (!target) {
      setNotice(error, failureMessage('invalid'));
      shake(addressField);
      input.focus();
      return;
    }
    void tap();
    setNotice(error, '');
    addCert.disabled = true;
    const outcome = await importCertificate(target.host, target.port);
    addCert.disabled = false;
    if (outcome === 'imported') {
      void notify(NotificationType.Success);
      form.requestSubmit();
    } else if (outcome !== 'cancelled') {
      void notify(NotificationType.Error);
      setNotice(error, certFailureMessage(outcome));
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    void tap(ImpactStyle.Medium);
    reset();
    input.disabled = true;
    submit.disabled = true;
    addCert.disabled = true;
    input.blur();
    submit.replaceChildren(el('span', { className: 'spin' }), t('native.connect.checking'));
    setKicker(card, t('native.connect.checking'), { busy: true });
    const result = await probeServer(input.value, get);
    if (result.ok) {
      setKicker(card, t('native.connect.connected'), { tone: 'ok', glyph: I.lock });
      found.hidden = false;
      submit.textContent = t('native.connect.connected');
      await connected(result.url);
      return;
    }
    fail(result.reason, result.gate, result.url, result.cert);
  });

  demo.addEventListener('click', () => runDemo(demo, error));

  if (opts.recheck && prefill) form.requestSubmit();
  else if (!prefill) requestAnimationFrame(() => input.focus());
}

/** A small panel with a mark, a title, what to do, and the help page. */
function panelHead(glyph: string, title: string): HTMLElement {
  return el('div', { className: 'panel-head' }, el('i', {}, icon(glyph, 18)), el('b', {}, title));
}
function helpLink(text: string, href: string): HTMLAnchorElement {
  const link = externalLink(text, href, 'panel-help');
  link.append(icon(I.out, 13, 'flip'));
  return link;
}

/**
 * A sign-in page of the user's own stands in front of the server (authGate.ts):
 * say which one, offer to sign in to it inside the app, which keeps its session
 * as a browser would, and how to let the app through instead.
 */
function fillGatePanel(panel: HTMLElement, gate: AuthGate, server: string): void {
  const name = gate.kind === 'unknown' || gate.kind === 'basic' ? null : AUTH_GATE_NAMES[gate.kind];
  const title =
    gate.kind === 'basic'
      ? t('native.gate.titleBasic')
      : name
        ? t('native.gate.title', { name })
        : t('native.gate.titleUnknown');
  const children: Node[] = [panelHead(I.gate, title)];
  if (canSignInInApp(gate)) {
    const signIn = el(
      'button',
      { type: 'button', className: 'panel-btn' },
      name ? t('native.gate.signIn', { name }) : t('native.gate.signInGeneric')
    );
    signIn.addEventListener('click', () => {
      void tap(ImpactStyle.Medium);
      void connected(server, gate.loginHost ? [gate.loginHost] : []);
    });
    children.push(
      el('p', {}, t('native.gate.hint')),
      signIn,
      el('p', { className: 'panel-note' }, t('native.gate.googleNote'))
    );
  } else {
    children.push(el('p', {}, t('native.gate.basicHint')));
  }
  children.push(helpLink(t('native.gate.help'), AUTH_PROXY_DOCS_URL));
  panel.replaceChildren(...children);
  panel.hidden = false;
}

/**
 * A proxy in front of the server lets only devices with a client certificate
 * through (mutual TLS: Cloudflare, nginx, Caddy, Traefik). The panel offers to
 * add the certificate file for it, or another one when the proxy refused the
 * one shown; `retry` checks the server again once it is added.
 */
function fillCertPanel(panel: HTMLElement, cert: ClientCertDemand, retry: () => void): void {
  const status = el('p', { className: 'panel-status', role: 'status' });
  const choose = el(
    'button',
    { type: 'button', className: 'panel-btn' },
    cert.sent ? t('native.cert.chooseOther') : t('native.cert.choose')
  );
  choose.addEventListener('click', async () => {
    void tap(ImpactStyle.Medium);
    choose.disabled = true;
    status.textContent = '';
    const outcome = await importCertificate(cert.host, cert.port);
    choose.disabled = false;
    if (outcome === 'imported') {
      void notify(NotificationType.Success);
      retry();
    } else if (outcome !== 'cancelled') {
      void notify(NotificationType.Error);
      status.textContent = certFailureMessage(outcome);
    }
  });
  const hint = cert.sent ? t('native.cert.hintRefused') : t('native.cert.hint', { host: cert.host });
  panel.replaceChildren(
    panelHead(I.key, cert.sent ? t('native.cert.titleRefused') : t('native.cert.title')),
    el('p', {}, hint),
    choose,
    status,
    helpLink(t('native.cert.help'), CLIENT_CERT_DOCS_URL)
  );
  panel.hidden = false;
}

/** Imports a certificate file for host and port: 'imported', 'cancelled', or why it failed. */
async function importCertificate(
  host: string,
  port: number
): Promise<'imported' | 'cancelled' | ClientCertificateFailure> {
  try {
    const result = await TrekShell.importClientCertificate({
      host,
      port,
      labels: {
        title: t('native.cert.passwordTitle'),
        message: t('native.cert.passwordMessage'),
        placeholder: t('native.cert.passwordPlaceholder'),
        ok: t('native.cert.passwordOk'),
        cancel: t('native.cert.passwordCancel'),
        wrongPassword: t('native.cert.passwordWrong'),
      },
    });
    if (result.result === 'failed') return result.failure ?? 'format';
    return result.result;
  } catch {
    return 'store';
  }
}

function certFailureMessage(failure: ClientCertificateFailure): string {
  switch (failure) {
    case 'no_key':
      return t('native.cert.errorNoKey');
    case 'expired':
      return t('native.cert.errorExpired');
    case 'not_yet_valid':
      return t('native.cert.errorNotYetValid');
    case 'store':
      return t('native.cert.errorStore');
    case 'format':
      return t('native.cert.errorFormat');
  }
}

// ── States of their own ─────────────────────────────────────────────────────
/** A screen that says where things stand: the landscape, the card, a title, what to do. */
function stateScreen(o: {
  camera: Camera;
  kicker: string;
  glyph: string;
  host: string;
  tone?: 'ok' | 'bad';
  busy?: boolean;
  title: string;
  text: string;
  extra?: Node[];
  dock: Node[];
  back?: () => void;
}): { screen: Screen; card: GlassCard; title: HTMLElement; text: HTMLElement; dock: HTMLElement } {
  const card = glassCard(o.kicker, o.glyph, [el('b', {}, o.host)]);
  setKicker(card, o.kicker, { tone: o.tone, busy: o.busy });
  const title = el('h1', { className: 'title' }, o.title);
  const text = el('p', { className: 'sub' }, o.text);
  const dock = el('div', { className: 'dock' }, ...o.dock);
  const screen = show('tall', o.camera, {
    back: o.back,
    overlay: [card.node],
    content: [el('div', { className: 'pad form' }, title, text, ...(o.extra ?? [])), dock],
  });
  card.fit();
  return { screen, card, title, text, dock };
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

async function runDemo(button: HTMLButtonElement, error?: HTMLElement): Promise<void> {
  void tap();
  if (error) setNotice(error, '');
  button.disabled = true;
  const result = await probeDemo(get);
  if (result.ok) {
    await connected(result.url);
    return;
  }
  button.disabled = false;
  if (error) {
    setNotice(error, failureMessage(result.reason));
  } else {
    void notify(NotificationType.Error);
  }
}

/** The server takes over: a beat so the success registers, then the web view goes there. */
async function connected(url: string, signInHosts: string[] = []): Promise<void> {
  void notify(NotificationType.Success);
  await new Promise((r) => setTimeout(r, 700));
  await TrekShell.setServer({
    url,
    labels: {
      signInHint: t('native.signInBar.hint'),
      changeServer: t('native.changeServer'),
      errorPageHint: t('native.errorPageBar.hint'),
    },
    ...(signInHosts.length ? { signInHosts } : {}),
  });
}

function showUnreachable(server: string, cert?: ClientCertDemand, failure?: string): void {
  const host = hostOf(server);
  const panel = el('div', { className: 'panel', role: 'alert', hidden: true });
  if (cert) fillCertPanel(panel, cert, () => void TrekShell.reload());
  const retry = el('button', { type: 'button', className: cert ? 'cta2' : 'cta' }, t('native.offline.retry'));
  retry.addEventListener('click', () => {
    void tap();
    retry.disabled = true;
    retry.replaceChildren(el('span', { className: 'spin' }), t('native.connect.checking'));
    void TrekShell.reload();
  });
  const change = el('button', { type: 'button', className: 'link' }, t('native.changeServer'));
  change.addEventListener('click', () => {
    void tap();
    void TrekShell.resetServer();
  });
  stateScreen({
    camera: cameraForPlan(2),
    kicker: cert ? t('native.cert.unreachableTitle') : t('native.connect.kickerUnreachable'),
    glyph: cert ? I.key : I.wifiOff,
    host,
    tone: 'bad',
    title: cert ? t('native.cert.unreachableTitle') : t('native.offline.title'),
    text: cert ? t('native.cert.unreachableHint', { server: host }) : t('native.offline.hint', { server: host }),
    extra: cert ? [panel] : [],
    dock: [
      retry,
      change,
      // The cause in the web view's own terms, small: what a report needs, not a second message.
      ...(failure ? [el('p', { className: 'diag', dir: 'ltr' }, failure.slice(0, 120))] : []),
    ],
  });
}

// ── Start ───────────────────────────────────────────────────────────────────
/**
 * On a phone the status bar sits on the landscape's sea, which a soft shade at
 * the top keeps dark: light clock and icons. On a wide screen it also crosses
 * the light column beside the landscape, where light icons would vanish, so the
 * first screens hide it there. The server's UI sets its own style once it loads
 * (native/nativeApp.ts). Fails quietly where there is no status bar.
 */
async function paintStatusBar(): Promise<void> {
  try {
    // Below the bar on an older Android WebView the page stops, and the bar
    // stands on the window's light colour instead: dark icons there.
    await StatusBar.setStyle({ style: pageUnderStatusBar() ? Style.Dark : Style.Light });
    if (wideLayout.matches) await StatusBar.hide();
    else await StatusBar.show();
  } catch {
    /* web / unavailable: no native status bar to style */
  }
}

/**
 * Android's back gesture steps back through the first screens as their own
 * back button does, and only leaves the app from a screen that has none.
 */
function followBackGesture(): void {
  try {
    void App.addListener('backButton', () => {
      const back = current?.querySelector<HTMLButtonElement>('.back');
      if (back) back.click();
      else void App.minimizeApp();
    });
  } catch {
    /* web / unavailable: no system back gesture */
  }
}

/**
 * The keyboard closes the ways it does in an iOS app: a tap beside the fields,
 * or a drag of the screen. A web view keeps it open for both, and on the claim
 * screen the keyboard covered the terms with no way to put it away.
 */
function letKeyboardClose(): void {
  const isField = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"], .fld');
  const close = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && isField(active)) active.blur();
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!isField(e.target)) close();
    },
    true
  );
  let startY: number | null = null;
  document.addEventListener(
    'touchstart',
    (e) => {
      startY = isField(e.target) ? null : (e.touches[0]?.clientY ?? null);
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      const y = e.touches[0]?.clientY;
      if (startY !== null && y !== undefined && Math.abs(y - startY) > 10) {
        startY = null;
        close();
      }
    },
    { passive: true }
  );
}

/**
 * Whether the remembered server failed for want of a client certificate. Asked
 * only when the app saw that server ask for one in this run, and then checked
 * once more, so a server that is merely offline is not taken for one that
 * refused the certificate.
 */
async function certificateDemand(server: string): Promise<ClientCertDemand | null> {
  try {
    const { request } = await TrekShell.clientCertificate();
    if (!request || request.host !== new URL(server).hostname.toLowerCase()) return null;
    const result = await probeServer(server, get);
    return result.ok ? null : (result.cert ?? null);
  } catch {
    return null;
  }
}

async function start(): Promise<void> {
  void paintStatusBar();
  wideLayout.addEventListener('change', () => void paintStatusBar());
  followBackGesture();
  letKeyboardClose();
  let url: string | null;
  let previousUrl: string | null | undefined;
  let failure: string | null | undefined;
  try {
    ({ url, previousUrl, failure } = await TrekShell.getServer());
  } catch {
    // No native shell under us (a web preview, or a simulator without the
    // plugin): there is no remembered server, so start at the welcome screen
    // rather than leaving a blank page.
    showWelcome();
    await SplashScreen.hide().catch(() => {});
    return;
  }
  if (!url && previousUrl) {
    // An update asks to check the server once more. Out of reach (a trip, a
    // server at home), that check cannot run: with a stored copy of the UI the
    // app starts on that and checks on a later launch. Only for a server that
    // did not answer, never for one that answered with a reason to stop.
    const probe = await probeServer(previousUrl, get).catch(() => null);
    if (!probe || (!probe.ok && probe.reason === 'unreachable')) {
      const opened = await TrekShell.openOfflineCopy().then(
        (r) => r.opened,
        () => false
      );
      if (opened) return;
    }
    showConnect(previousUrl, { recheck: true });
  } else if (!url) {
    showWelcome();
  } else {
    // Only reached when loading the server failed. A proxy that wanted a client
    // certificate says so here, before the offline copy would start a UI that
    // cannot reach its server.
    const cert = await certificateDemand(url);
    if (cert) {
      showUnreachable(url, cert);
    } else {
      // On iOS the stored copy of its start page brings the offline-capable UI up anyway.
      const { opened } = await TrekShell.openOfflineCopy();
      if (opened) return;
      showUnreachable(url, undefined, failure ?? undefined);
    }
  }
  await SplashScreen.hide();
}

void start();
