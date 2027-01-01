import { createHash } from 'node:crypto';
import { Router, type Response } from 'express';
import { getFirestore } from '../firebaseAdmin.js';
import { verifyAdminToken } from '../adminAuth.js';
import { uploadedPicturePath } from '../../src/lib/uploadedPicture.ts';
import { CutoutError, cutOutDish, menuPicture } from '../services/dishCutout.js';

/**
 * Pictures of dishes the owner adds himself. They live in Firestore (`menu_pictures`), which the restaurant already
 * has: one cut picture is about 150 KB, far below the 1 MB a document may hold.
 */
const router = Router();
const COLLECTION = 'menu_pictures';
const MAX_STORED = 900_000;
const KEPT = 40;
const kept = new Map<string, Buffer>();

function keep(key: string, picture: Buffer): Buffer {
  kept.delete(key);
  kept.set(key, picture);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return picture;
}

async function storedPicture(id: string): Promise<Buffer | undefined> {
  const known = kept.get(id);
  if (known) return keep(id, known);
  const snap = await getFirestore().collection(COLLECTION).doc(id).get();
  const data = snap.exists ? snap.data()?.picture : undefined;
  return data ? keep(id, Buffer.from(data)) : undefined;
}

function send(res: Response, picture: Buffer) {
  res.setHeader('Content-Type', 'image/webp');
  // The address changes with the picture, so a phone may keep it for good.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  // The web app inside the APK draws it on a canvas from another origin.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.removeHeader('Access-Control-Allow-Credentials');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(picture);
}

router.post('/admin/menu/pictures', verifyAdminToken, async (req, res) => {
  const photo = req.body?.photo;
  if (typeof photo !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo)) {
    return res.status(400).json({ error: 'A picture is required.', code: 'unreadable' });
  }
  try {
    const { picture, height, rim } = await cutOutDish(Buffer.from(photo, 'base64'));
    if (picture.length > MAX_STORED) return res.status(422).json({ error: 'The picture is too detailed.', code: 'unreadable' });
    const id = createHash('sha256').update(picture).digest('hex').slice(0, 24);
    await getFirestore().collection(COLLECTION).doc(id).set({ picture, height, createdAt: new Date().toISOString() });
    keep(id, picture);
    return res.json({ success: true, id, height, rim, image: uploadedPicturePath({ id, rim, height, pours: false, has: [] }) });
  } catch (error) {
    if (error instanceof CutoutError) return res.status(422).json({ error: 'The picture cannot be used.', code: error.problem });
    console.error('[MenuPictures] Failed to save a picture:', error);
    return res.status(500).json({ error: 'Failed to save the picture.' });
  }
});

router.get('/menu-pictures/:id/:file', async (req, res) => {
  const { id, file } = req.params;
  const isMenu = file === 'menu.webp';
  if (!/^[a-f0-9]{24}$/.test(id) || (!isMenu && file !== 'exploded.webp')) return res.status(404).json({ error: 'Not found' });
  try {
    const picture = await storedPicture(id);
    if (!picture) return res.status(404).json({ error: 'Not found' });
    if (!isMenu) return send(res, picture);
    const rim = Math.min(1600, Math.max(0, Math.trunc(Number(req.query.rim)) || 0));
    const key = `${id}:${rim}`;
    return send(res, keep(key, kept.get(key) ?? await menuPicture(picture, rim)));
  } catch (error) {
    if (error instanceof CutoutError) return res.status(404).json({ error: 'Not found' });
    console.error('[MenuPictures] Failed to read a picture:', error);
    return res.status(503).json({ error: 'The picture is not available now.' });
  }
});

export default router;
