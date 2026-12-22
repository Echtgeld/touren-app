import { Alert, type AlertButton, Appearance, Share } from 'react-native';

/** Teile von React Native, die es im Browser nicht gibt: Hinweisfenster, Hell/Dunkel, Text teilen */

/* ---------- Hell/Dunkel ---------- */

type Scheme = 'light' | 'dark';
const system = window.matchMedia('(prefers-color-scheme: dark)');
let fixed: Scheme | null = null;
const listeners = new Set<(e: { colorScheme: Scheme }) => void>();
const scheme = (): Scheme => fixed ?? (system.matches ? 'dark' : 'light');
const notify = () => listeners.forEach((l) => l({ colorScheme: scheme() }));
system.addEventListener('change', notify);

Object.assign(Appearance, {
  getColorScheme: scheme,
  setColorScheme: (s: Scheme | 'unspecified' | null) => {
    fixed = s === 'light' || s === 'dark' ? s : null;
    notify();
  },
  addChangeListener: (fn: (e: { colorScheme: Scheme }) => void) => {
    listeners.add(fn);
    return { remove: () => listeners.delete(fn) };
  },
});

/* ---------- Hinweisfenster ---------- */

const VARS: Record<Scheme, string> = {
  light: '--flaeche:#fff;--flaeche2:#e9e6dc;--text:#1b1a16;--linie:#e5e2d9;--rot:#d64545;--akzent:#6a7114;--auf-akzent:#fff',
  dark: '--flaeche:#32312f;--flaeche2:#454442;--text:#eeede9;--linie:#4a4947;--rot:#ff8a75;--akzent:#c1c054;--auf-akzent:#1b1a16',
};

type Job = { title: string; text?: string; buttons: AlertButton[]; input?: string };
const queue: Job[] = [];
let open = false;

function next() {
  const job = queue.shift();
  if (open || !job) return;
  open = true;
  const box = document.createElement('div');
  box.className = 'hinweis';
  box.style.cssText = VARS[scheme()];
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-label', job.title);
  const inner = box.appendChild(document.createElement('div'));
  inner.appendChild(document.createElement('h2')).textContent = job.title;
  if (job.text) inner.appendChild(document.createElement('p')).textContent = job.text;
  let input: HTMLInputElement | null = null;
  if (job.input != null) {
    input = inner.appendChild(document.createElement('input'));
    input.value = job.input;
  }
  const close = (b?: AlertButton) => {
    box.remove();
    document.removeEventListener('keydown', onKey, true);
    open = false;
    (b?.onPress as ((v?: string) => void) | undefined)?.(input?.value);
    next();
  };
  const cancel = job.buttons.find((b) => b.style === 'cancel') ?? (job.buttons.length === 1 ? job.buttons[0] : undefined);
  // Enter löst nie etwas Endgültiges aus
  const main = job.buttons.find((b) => b.style !== 'cancel' && b.style !== 'destructive');
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && cancel) close(cancel);
    else if (e.key === 'Enter' && input && main) close(main);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('keydown', onKey, true);
  // Abbrechen steht unten, wie am iPhone
  const ordered = [...job.buttons.filter((b) => b.style !== 'cancel'), ...job.buttons.filter((b) => b.style === 'cancel')];
  for (const b of ordered) {
    const el = inner.appendChild(document.createElement('button'));
    el.textContent = b.text ?? 'OK';
    if (b.style === 'destructive') el.className = 'rot';
    else if (b === main) el.className = 'haupt';
    el.onclick = () => close(b);
  }
  document.body.appendChild(box);
  (input ?? inner.querySelector<HTMLElement>('button.haupt') ?? inner.querySelector('button'))?.focus();
  input?.select();
}

Object.assign(Alert, {
  alert: (title: string, text?: string, buttons?: AlertButton[]) => {
    queue.push({ title, text, buttons: buttons?.length ? buttons : [{ text: 'OK' }] });
    next();
  },
  prompt: (title: string, text?: string, onDone?: ((v: string) => void) | AlertButton[], _type?: string, value?: string) => {
    const buttons: AlertButton[] = Array.isArray(onDone) ? onDone : [{ text: 'Abbrechen', style: 'cancel' }, { text: 'OK', onPress: (v?: unknown) => onDone?.(String(v ?? '')) }];
    queue.push({ title, text, buttons, input: value ?? '' });
    next();
  },
});

/* ---------- Text teilen: am PC in die Zwischenablage ---------- */

Object.assign(Share, {
  share: async ({ message }: { message?: string }) => {
    try {
      await navigator.clipboard.writeText(message ?? '');
      Alert.alert('Kopiert', 'Der Text ist in der Zwischenablage. Füge ihn mit Strg + V ein, z. B. in WhatsApp Web.');
    } catch {
      Alert.alert('Kopieren nicht möglich', 'Der Browser hat den Zugriff auf die Zwischenablage nicht erlaubt.');
    }
    return { action: 'sharedAction' };
  },
});
