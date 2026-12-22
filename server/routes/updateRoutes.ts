import { createHash } from 'node:crypto';
import { Router } from 'express';
import semver from 'semver';
import { getFirestore } from '../firebaseAdmin.js';
import { verifyAdminToken } from '../adminAuth.js';
import { secureCompare } from './authRoutes.js';

const router = Router();

// The live-update channel tells every installed app where to download the new APK, so the
// URL must be an asset of THIS repository's GitHub releases (what build-apk.yml publishes).
// Android also refuses an update signed with a different key, but an allowlist stops the
// download prompt from ever pointing somewhere else.
const ALLOWED_APK_PATH_PREFIX = '/Nohkeyra/Pu/releases/download/';

export function isAllowedApkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      url.port === '' &&
      !url.username &&
      !url.password && !url.search && !url.hash &&
      url.pathname.startsWith(ALLOWED_APK_PATH_PREFIX) &&
      url.pathname.endsWith('.apk')
    );
  } catch {
    return false;
  }
}

const INVALID_APK_URL_MESSAGE = 'apkUrl must be an .apk asset from this repository\'s GitHub releases.';

const DEFAULT_VERSION_CONFIG = {
  latestVersion: '1.3.448',
  minVersion: '1.2.0',
  buildNumber: 580,
  apkUrl: 'https://github.com/Nohkeyra/Pu/releases/download/v1.3.448/app-release-signed.apk',
  bundleUrl: '',
  bundleSha256: '',
  releaseNotes: [
    'Prestasi aplikasi & kestabilan haptik dipertingkatkan.',
    'Penyelarasan pesanan automatik & keselamatan Firebase diperkemas.',
    'Sokongan muat turun APK langsung dan Capgo OTA Live Updates.'
  ],
  forceUpdate: false,
  updatedAt: new Date().toISOString(),
  publishedBy: 'System Admin'
};

async function verifyDirectReleaseUrl(url: string, fetcher: typeof fetch, requireContentLength = false): Promise<'verified' | 'missing' | 'unavailable'> {
  try {
    const response = await fetcher(url, {
      method: 'HEAD',
      headers: { 'User-Agent': 'RestoranWawasan-Server/1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return 'missing';
    if (!response.ok) return 'unavailable';
    if (requireContentLength) {
      const rawLength = response.headers?.get?.('content-length');
      if (rawLength !== null && rawLength !== undefined) {
        const size = Number(rawLength);
        if (!Number.isFinite(size) || size <= 0) return 'missing';
      }
    }
    return 'verified';
  } catch {
    return 'unavailable';
  }
}

// Only publish an uploaded asset from the exact stable GitHub release.
export async function verifyPublishedRelease(version: string, apkUrl: string, bundleUrl = '', fetcher = fetch): Promise<'verified' | 'missing' | 'unavailable'> {
  if (!semver.valid(version) || !isAllowedApkUrl(apkUrl)
      || !apkUrl.startsWith(`https://github.com${ALLOWED_APK_PATH_PREFIX}v${version}/`)) return 'missing';
  if (bundleUrl) {
    try {
      const url = new URL(bundleUrl);
      if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port || url.username || url.password
          || url.search || url.hash || !url.pathname.startsWith(`${ALLOWED_APK_PATH_PREFIX}v${version}/`)
          || !url.pathname.endsWith('.zip')) return 'missing';
    } catch { return 'missing'; }
  }

  const encodedVersion = encodeURIComponent(version);
  const apiHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RestoranWawasan-Server/1.0',
  };
  const githubToken = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (githubToken) {
    apiHeaders.Authorization = `Bearer ${githubToken}`;
  }

  let apiUnavailableReason: string | null = null;
  try {
    const response = await fetcher(`https://api.github.com/repos/Nohkeyra/Pu/releases/tags/v${encodedVersion}`, {
      headers: apiHeaders,
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return 'missing';
    if (response.ok) {
      const release = await response.json() as { tag_name?: string; draft?: boolean; prerelease?: boolean; assets?: { state?: string; browser_download_url?: string; size?: number }[] };
      if (release.tag_name !== `v${version}` || release.draft !== false || release.prerelease !== false || !Array.isArray(release.assets)) return 'missing';
      const hasAsset = (url: string) => release.assets?.some(asset => asset.state === 'uploaded' && typeof asset.size === 'number' && asset.size > 0 && asset.browser_download_url === url);
      return hasAsset(apkUrl) && (!bundleUrl || hasAsset(bundleUrl)) ? 'verified' : 'missing';
    }
    apiUnavailableReason = `HTTP ${response.status}`;
  } catch (err) {
    apiUnavailableReason = err instanceof Error ? err.message : 'network error';
  }

  // Render shares egress IPs across tenants, so unauthenticated api.github.com calls can hit the
  // 60 req/hr IP rate limit (HTTP 403/429). Verify the published tag and release asset URLs directly.
  console.warn(`[UpdateRoutes] GitHub API release check failed (${apiUnavailableReason}); falling back to direct release verification.`);
  const tagStatus = await verifyDirectReleaseUrl(`https://github.com/Nohkeyra/Pu/releases/tag/v${encodedVersion}`, fetcher);
  if (tagStatus !== 'verified') return tagStatus;
  const apkStatus = await verifyDirectReleaseUrl(apkUrl, fetcher, true);
  if (apkStatus !== 'verified') return apkStatus;
  if (bundleUrl) {
    return verifyDirectReleaseUrl(bundleUrl, fetcher, true);
  }
  return 'verified';
}

// The Capgo updater refuses a bundle without a checksum and installs one only when the
// downloaded zip has this exact SHA-256. The server reads the zip once when it is
// published, so a release asset swapped on GitHub afterwards cannot reach phones.
const MAX_BUNDLE_BYTES = 64 * 1024 * 1024;

const RELEASE_BUNDLE_PATH = /^\/Nohkeyra\/Pu\/releases\/download\/v[0-9A-Za-z.+-]+\/[A-Za-z0-9._-]+\.zip$/;

/** Rebuilds a release bundle URL on github.com, or null for any other address. */
function releaseBundleUrl(bundleUrl: string): string | null {
  try {
    const url = new URL(bundleUrl);
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port || url.username || url.password
        || url.search || url.hash || !RELEASE_BUNDLE_PATH.test(url.pathname)) return null;
    return `https://github.com${url.pathname}`;
  } catch {
    return null;
  }
}

export async function computeBundleSha256(bundleUrl: string, fetcher = fetch): Promise<string | null> {
  // Only ever read this repository's own release assets on github.com.
  const safeUrl = releaseBundleUrl(bundleUrl);
  if (!safeUrl) return null;
  try {
    const response = await fetcher(safeUrl, {
      headers: { 'User-Agent': 'RestoranWawasan-Server/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok || !response.body) return null;
    const hash = createHash('sha256');
    const reader = response.body.getReader();
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BUNDLE_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      hash.update(value);
    }
    return total > 0 ? hash.digest('hex') : null;
  } catch {
    return null;
  }
}

function validVersionMetadata(version: string, minVersion: string, buildNumber: number): boolean {
  return Boolean(semver.valid(version) && semver.valid(minVersion) && semver.lte(minVersion, version)
    && Number.isSafeInteger(buildNumber) && buildNumber > 0);
}

// Build-time constants identify source versions, not published releases.
const NO_PUBLISHED_RELEASE = {
  ...DEFAULT_VERSION_CONFIG,
  latestVersion: '0.0.0',
  minVersion: '0.0.0',
  buildNumber: 0,
  apkUrl: '',
  bundleUrl: '',
  bundleSha256: '',
  releaseNotes: [],
  forceUpdate: false,
  publishedBy: 'Unavailable',
};

router.get('/app-version', async (_req, res) => {
  try {
    const db = getFirestore();
    const docRef = db.collection('app_config').doc('version');
    const docSnap = await docRef.get();
    if (docSnap.exists) {
      const data = docSnap.data() || {};
      if (typeof data.latestVersion === 'string' && semver.valid(data.latestVersion)
        && typeof data.apkUrl === 'string' && isAllowedApkUrl(data.apkUrl)) {
        return res.json({ success: true, ...NO_PUBLISHED_RELEASE, ...data });
      }
    }
    return res.json({ success: true, ...NO_PUBLISHED_RELEASE });
  } catch {
    return res.json({ success: true, ...NO_PUBLISHED_RELEASE });
  }
});

router.post('/app-version/github-sync', async (req, res) => {
  try {
    const secret = process.env.RELEASE_SYNC_SECRET;
    if (!secret || secret.trim() === '') {
      return res.status(503).json({ error: 'Release sync is not configured on this server.' });
    }

    const headerVal = req.headers['x-github-token'];
    const incomingToken = Array.isArray(headerVal) ? headerVal[0] : headerVal;

    if (!incomingToken || typeof incomingToken !== 'string' || !secureCompare(incomingToken.trim(), secret.trim())) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or missing sync token' });
    }

    const { version, buildNumber, apkUrl, releaseNotes } = req.body;
    if (!version) {
      return res.status(400).json({ error: 'version is required' });
    }

    const payload = {
      latestVersion: String(version).trim(),
      minVersion: '1.2.0',
      buildNumber: Number(buildNumber),
      apkUrl: String(apkUrl || `https://github.com/Nohkeyra/Pu/releases/download/v${version}/app-release-signed.apk`).trim(),
      bundleUrl: '',
      bundleSha256: '',
      releaseNotes: Array.isArray(releaseNotes) 
        ? releaseNotes 
        : [releaseNotes ? String(releaseNotes) : 'Kemaskini automatik dari pelepasan GitHub.'],
      forceUpdate: false,
      updatedAt: new Date().toISOString(),
      publishedBy: 'GitHub Actions Auto-Sync'
    };

    if (!isAllowedApkUrl(payload.apkUrl)) {
      return res.status(400).json({ error: INVALID_APK_URL_MESSAGE });
    }
    if (!validVersionMetadata(payload.latestVersion, payload.minVersion, payload.buildNumber)) {
      return res.status(400).json({ error: 'Invalid release version or build number.' });
    }
    const release = await verifyPublishedRelease(payload.latestVersion, payload.apkUrl, payload.bundleUrl);
    if (release !== 'verified') {
      return res.status(release === 'missing' ? 409 : 503).json({ error: release === 'missing' ? 'Release asset is not published.' : 'Could not verify GitHub release. Retry later.' });
    }

    const db = getFirestore();
    await db.collection('app_config').doc('version').set(payload, { merge: true });

    return res.json({ success: true, message: 'App live version updated automatically via GitHub Release!', config: payload });
  } catch (err) {
    console.error('[UpdateRoutes] GitHub release sync failed:', err);
    return res.status(500).json({ error: 'Unable to update app version configuration.' });
  }
});

router.post('/app-version', verifyAdminToken, async (req, res) => {
  try {
    const adminReq = req as typeof req & {
      adminPayload?: {
        jti?: string;
        sub?: string;
        role?: string;
      };
    };

    const { latestVersion, minVersion, buildNumber, apkUrl, bundleUrl, releaseNotes, forceUpdate } = req.body;
    if (!latestVersion) {
      return res.status(400).json({ error: 'latestVersion is required' });
    }

    const payload = {
      latestVersion: String(latestVersion).trim(),
      minVersion: String(minVersion || '1.2.0').trim(),
      buildNumber: Number(buildNumber),
      apkUrl: String(apkUrl || DEFAULT_VERSION_CONFIG.apkUrl).trim(),
      bundleUrl: String(bundleUrl || '').trim(),
      bundleSha256: '',
      releaseNotes: Array.isArray(releaseNotes) ? releaseNotes : [String(releaseNotes)],
      forceUpdate: Boolean(forceUpdate),
      updatedAt: new Date().toISOString(),
      publishedBy: adminReq.adminPayload?.sub || adminReq.adminPayload?.jti || 'System Admin'
    };

    if (!isAllowedApkUrl(payload.apkUrl)) {
      return res.status(400).json({ error: INVALID_APK_URL_MESSAGE });
    }
    if (!validVersionMetadata(payload.latestVersion, payload.minVersion, payload.buildNumber)) {
      return res.status(400).json({ error: 'Invalid release version or build number.' });
    }
    const release = await verifyPublishedRelease(payload.latestVersion, payload.apkUrl, payload.bundleUrl);
    if (release !== 'verified') {
      return res.status(release === 'missing' ? 409 : 503).json({ error: release === 'missing' ? 'Release asset is not published.' : 'Could not verify GitHub release. Retry later.' });
    }
    if (payload.bundleUrl) {
      const bundleSha256 = await computeBundleSha256(payload.bundleUrl);
      if (!bundleSha256) {
        return res.status(503).json({ error: 'Could not read the OTA bundle to record its checksum. Retry later.' });
      }
      payload.bundleSha256 = bundleSha256;
    }

    const db = getFirestore();
    await db.collection('app_config').doc('version').set(payload, { merge: true });

    return res.json({ success: true, message: 'App live version updated successfully', config: payload });
  } catch (err) {
    console.error('[UpdateRoutes] Admin app-version update failed:', err);
    return res.status(500).json({ error: 'Unable to update app version configuration.' });
  }
});

export default router;
