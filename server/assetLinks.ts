import type express from 'express';
// Bundled at build time so Render serves exactly the file Vercel serves.
// Do not switch back to res.sendFile: Express 5 refuses any path with a dot
// folder (".well-known") and answered 404, so App Links never verified on Render.
import assetLinks from '../public/.well-known/assetlinks.json';

export const ASSET_LINKS_PATHS = ['/.well-known/assetlinks.json', '/api/.well-known/assetlinks.json'];

const body = JSON.stringify(assetLinks);

// Digital Asset Links for Android App Links verification.
export function mountAssetLinks(app: express.Express): void {
  app.get(ASSET_LINKS_PATHS, (_req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/json').send(body);
  });
}
