import { useId, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getAssetUrl } from '@/lib/utils';
import { readUploadedPicture, uploadedExplodedPath, uploadedPicturePath } from '@/lib/uploadedPicture';
import { PART_NAMES, type PartName } from '../order/dishRiseLayout';

/** What guests are most often allergic to; the preview names them under the dish. */
const ALLERGENS: PartName[] = ['prawns', 'belacan', 'squid', 'cockles', 'fish', 'egg_raw', 'peanuts', 'cashews', 'milk', 'flour', 'sesame', 'light_soy'];
const LONGEST_SIDE = 2200;
const MAX_AS_IT_IS = 8_000_000;

interface MenuPictureFieldProps {
  language: 'en' | 'bm';
  image: string;
  isDrink: boolean;
  authHeaders: () => HeadersInit;
  getApiUrl: (endpoint: string) => string;
  onChange: (image: string) => void;
  onBusy: (busy: boolean) => void;
}

function asBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsDataURL(blob);
  });
}

/** Small enough to send over a phone connection. A PNG is kept as it is, for it may be cut out already. */
async function preparePhoto(file: File): Promise<string> {
  if (file.type === 'image/png' && file.size <= MAX_AS_IT_IS) return asBase64(file);
  const url = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode().catch(() => { throw new Error('unreadable'); });
    const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.naturalWidth, picture.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(picture.naturalWidth * scale);
    canvas.height = Math.round(picture.naturalHeight * scale);
    canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.93));
    if (!blob) throw new Error('unreadable');
    return await asBase64(blob);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture of a dish: chosen from the phone, cut out by the server, with a line where the plate begins. */
export function MenuPictureField({ language, image, isDrink, authHeaders, getApiUrl, onChange, onBusy }: MenuPictureFieldProps) {
  const tText = (en: string, bm: string) => (language === 'bm' ? bm : en);
  const input = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const sliderId = useId();
  const allergenId = useId();
  const own = readUploadedPicture(image);

  const problemText = (code: string) => {
    switch (code) {
      case 'not_blue': return tText('The ground must be one flat blue (#0047FF), without shadow or shading.', 'Latar mesti satu warna biru rata (#0047FF), tanpa bayang atau warna berlapis.');
      case 'empty': return tText('No dish was found in the picture.', 'Tiada hidangan dijumpai dalam gambar.');
      case 'unreadable': return tText('The picture could not be read. Use an upright JPG or PNG.', 'Gambar tidak dapat dibaca. Guna JPG atau PNG yang menegak.');
      default: return tText('The picture was not uploaded. Check the connection and try again.', 'Gambar tidak dimuat naik. Semak sambungan dan cuba lagi.');
    }
  };

  const upload = async (file: File | undefined) => {
    if (!file || isBusy) return;
    setIsBusy(true);
    onBusy(true);
    setProblem('');
    try {
      const photo = await preparePhoto(file);
      const response = await fetch(getApiUrl('/api/admin/menu/pictures'), {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ photo }),
      });
      const result = await response.json().catch(() => ({}));
      const made = readUploadedPicture(result.image);
      if (!response.ok || !made) throw new Error(result.code || 'failed');
      onChange(uploadedPicturePath({ ...made, pours: isDrink, has: own?.has ?? [] }));
    } catch (error) {
      setProblem(problemText(error instanceof Error ? error.message : ''));
    } finally {
      setIsBusy(false);
      onBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const exploded = own && getAssetUrl(uploadedExplodedPath(image)!);
  return (
    <div className="admin-field">
      <span>{tText('Picture', 'Gambar')}</span>
      <input ref={input} type="file" name="menu-picture" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1}
        aria-label={tText('Choose a picture', 'Pilih gambar')} onChange={event => void upload(event.target.files?.[0])} />
      {own && (
        <>
          <div className="admin-picture">
            {(['light', 'dark'] as const).map(ground => (
              <div key={ground} data-ground={ground}>
                <img src={exploded} alt="" />
                <i style={{ top: `${own.rim / own.height * 100}%` }} aria-hidden="true" />
              </div>
            ))}
          </div>
          <label htmlFor={sliderId}>{tText('Where the plate begins', 'Garisan di atas pinggan')}</label>
          <input id={sliderId} type="range" className="admin-picture-line" min={Math.round(own.height * 0.3)} max={Math.round(own.height * 0.95)} value={own.rim}
            onChange={event => onChange(uploadedPicturePath({ ...own, rim: Number(event.target.value) }))} />
          <span id={allergenId}>{tText('Contains', 'Mengandungi')}</span>
          <div className="admin-chips flex-wrap" role="group" aria-labelledby={allergenId}>
            {ALLERGENS.map(name => (
              <button type="button" key={name} aria-pressed={own.has.includes(name)}
                onClick={() => onChange(uploadedPicturePath({ ...own, has: own.has.includes(name) ? own.has.filter(one => one !== name) : [...own.has, name] }))}>
                {PART_NAMES[name][language]}
              </button>
            ))}
          </div>
        </>
      )}
      <Button type="button" variant="outline" isLoading={isBusy} onClick={() => input.current?.click()}>
        <ImagePlus className="size-4" aria-hidden="true" />
        {own ? tText('Change the picture', 'Tukar gambar') : tText('Choose a picture with a blue ground', 'Pilih gambar berlatar biru')}
      </Button>
      {problem && <p role="alert" className="text-sm font-normal text-[var(--ui-delete-text)]">{problem}</p>}
    </div>
  );
}
