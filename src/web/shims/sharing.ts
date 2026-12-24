import { File } from './fileSystem';

/** Am PC wird nicht geteilt, sondern heruntergeladen. */
export async function shareAsync(uri: string, options?: { dialogTitle?: string; mimeType?: string }) {
  const name = uri.startsWith('data:') ? `Summit ${options?.dialogTitle?.startsWith('Statistik') ? 'Statistik' : 'Tour'} ${new Date().toISOString().slice(0, 10)}.jpg` : new File(uri).name;
  const a = document.createElement('a');
  a.href = uri;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export const isAvailableAsync = async () => true;
