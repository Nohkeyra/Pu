/**
 * A dish picture the owner uploaded in Admin. Everything needed to open it travels in its own address, so every place
 * that already carries a dish's picture (menu, order, both apps) can open it without knowing more:
 * `/api/menu-pictures/<id>/menu.webp?rim=1017&of=1365&has=flour,egg_raw` (`pours=1` for a drink).
 */
export interface UploadedPicture {
  id: string;
  /** The row where the plate, bowl or glass begins, and how many rows the picture has. */
  rim: number;
  height: number;
  pours: boolean;
  /** What a guest may be allergic to. */
  has: string[];
}

export const UPLOADED_PICTURE = /^(https?:\/\/[^/]+)?\/api\/menu-pictures\/([a-f0-9]{24})\/menu\.webp\?([^#\s]{1,400})$/;

export function readUploadedPicture(path: unknown): UploadedPicture | undefined {
  const [, , id, query] = (typeof path === 'string' && UPLOADED_PICTURE.exec(path)) || [];
  if (!id) return undefined;
  const asked = new URLSearchParams(query);
  const rim = Number(asked.get('rim'));
  const height = Number(asked.get('of'));
  if (!Number.isInteger(rim) || !Number.isInteger(height) || height < 64 || height > 2000 || rim < 0 || rim > height - 16) return undefined;
  const has = (asked.get('has') ?? '').split(',').filter(name => /^[a-z_]{2,30}$/.test(name));
  return { id, rim, height, pours: asked.get('pours') === '1', has };
}

export function uploadedPicturePath({ id, rim, height, pours, has }: UploadedPicture): string {
  return `/api/menu-pictures/${id}/menu.webp?rim=${rim}&of=${height}${pours ? '&pours=1' : ''}${has.length ? `&has=${has.join(',')}` : ''}`;
}

/** The same picture with everything in the air, on the same host. */
export function uploadedExplodedPath(path: string): string | undefined {
  return readUploadedPicture(path) && path.replace(/\/menu\.webp\?.*$/, '/exploded.webp');
}
