import { register } from './fileSystem';

type Asset = { name: string; uri: string; size: number };
export type DocumentPickerResult = { canceled: true; assets: null } | { canceled: false; assets: Asset[] };

/** Dateiauswahl des Browsers */
export function getDocumentAsync(options?: { multiple?: boolean; type?: string }): Promise<DocumentPickerResult> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = !!options?.multiple;
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (r: DocumentPickerResult) => {
      input.remove();
      resolve(r);
    };
    input.onchange = () => done({ canceled: false, assets: Array.from(input.files ?? []).map((f) => ({ name: f.name, uri: register(f, f.name), size: f.size })) });
    input.addEventListener('cancel', () => done({ canceled: true, assets: null }));
    input.click();
  });
}
