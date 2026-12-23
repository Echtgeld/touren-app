import { File as StoredFile } from '@/web/shims/fileSystem';
import { download, shareBlob } from '@/web/shims/sharing';

/** Film herunterladen */
export const saveFilm = async (uri: string) => download(uri);

/** Film teilen, z. B. über die WhatsApp-App */
export async function shareFilm(uri: string) {
  const file = new StoredFile(uri);
  await shareBlob(file.blob, file.name, uri);
}
