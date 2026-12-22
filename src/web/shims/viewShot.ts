import html2canvas from 'html2canvas';

/** html2canvas schneidet bei einzeiligen Texten Unterlängen (g, p) ab, deshalb dort nichts abschneiden */
function onclone(_doc: Document, el: HTMLElement) {
  el.querySelectorAll<HTMLElement>('[dir="auto"]').forEach((t) => {
    t.style.overflow = 'visible';
  });
}

/** Bild einer Ansicht am PC (Ersatz für react-native-view-shot, das im Browser nicht läuft). */
export async function captureRef(ref: unknown, options?: { format?: string; quality?: number }) {
  const el = (ref && typeof ref === 'object' && 'current' in ref ? ref.current : ref) as HTMLElement | null;
  if (!el) throw new Error('Ansicht nicht gefunden');
  const canvas = await html2canvas(el, { scale: 3, useCORS: true, logging: false, onclone });
  return canvas.toDataURL(options?.format === 'png' ? 'image/png' : 'image/jpeg', options?.quality ?? 0.92);
}
