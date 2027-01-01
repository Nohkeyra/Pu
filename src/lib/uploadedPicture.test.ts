import { describe, expect, it } from 'vitest';
import { getApiUrl } from './api';
import { getAssetUrl } from './utils';
import { repairDishImage } from './imageRepair';
import { isMenuCutoutImage } from '@/constants/menuImages';
import { dishIngredients, dishVessel, getVerticalExplodedImage } from '@/components/order/verticalExplodedImage';
import { readUploadedPicture, uploadedPicturePath } from './uploadedPicture';

const path = '/api/menu-pictures/0123456789abcdef01234567/menu.webp?rim=1017&of=1365&has=flour,unknown_thing,egg_raw';

describe('an uploaded picture', () => {
  it('carries all it needs in its address', () => {
    expect(uploadedPicturePath(readUploadedPicture(path)!)).toBe(path);
    expect(readUploadedPicture(path.replace('rim=1017', 'rim=1360'))).toBeUndefined();
    expect(readUploadedPicture('/assets/dishes/cutouts/asam_laksa.webp')).toBeUndefined();
  });

  it('opens as the other dishes do, also from the address the APK uses', () => {
    for (const url of [path, `https://api.example.com${path}`]) {
      expect(getVerticalExplodedImage(url)).toBe(url.replace(/menu\.webp.*/, 'exploded.webp'));
      expect(dishVessel(url)).toEqual({ rim: 1017 / 1365, pours: false });
      expect(dishIngredients(url)).toEqual(['flour', 'egg_raw']);
      expect(isMenuCutoutImage(url)).toBe(true);
    }
    expect(dishVessel(`${path}&pours=1`)?.pours).toBe(true);
  });

  it('keeps its address on the way to the screen', () => {
    // No cache buster is added, and it is not sent through the image proxy.
    expect(getAssetUrl(path)).toBe(getApiUrl(path));
    expect(getAssetUrl(path).endsWith(path)).toBe(true);
    expect(repairDishImage({ id: 'x', image: path }, { useProxyForExternal: true, noFallback: true })).toBe(getApiUrl(path));
  });
});
