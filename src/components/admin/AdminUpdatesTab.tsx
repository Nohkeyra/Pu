import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/Toast';
import { useLanguage } from '@/context/LanguageContext';
import { formatDay } from '@/lib/dateUtils';
import { RefreshCw } from 'lucide-react';
import { 
  fetchLatestAppVersion, 
  publishAppUpdate, 
  DEFAULT_APK_URL,
  CURRENT_APP_VERSION,
  CURRENT_BUILD_NUMBER,
  type AppVersionConfig 
} from '@/services/updateService';
import { triggerLightImpact, triggerMediumImpact } from '@/lib/haptics';

interface AdminUpdatesTabProps {
  adminToken?: string;
  onPreviewModal?: (config: AppVersionConfig) => void;
}

export function AdminUpdatesTab({ adminToken, onPreviewModal }: AdminUpdatesTabProps) {
  const { language } = useLanguage();
  const { toast } = useToast();
  const isBM = language === 'bm';

  const [currentConfig, setCurrentConfig] = useState<AppVersionConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);

  // Form states
  const [version, setVersion] = useState(CURRENT_APP_VERSION);
  const [minVersion, setMinVersion] = useState('1.2.0');
  const [buildNumber, setBuildNumber] = useState(String(CURRENT_BUILD_NUMBER));
  const [apkUrl, setApkUrl] = useState(DEFAULT_APK_URL);
  const [bundleUrl, setBundleUrl] = useState('');
  const [releaseNotesRaw, setReleaseNotesRaw] = useState(
    '1. Penambahbaikan prestasi & tindak balas aplikasi.\n2. In-App Live Updates untuk kemas kini terus APK.\n3. Penyelarasan notifikasi real-time.'
  );
  const [forceUpdate, setForceUpdate] = useState(false);

  // GitHub sync states
  const [githubVersion, setGithubVersion] = useState('');
  const [githubApkUrl, setGithubApkUrl] = useState('');
  const [githubReleaseNotes, setGithubReleaseNotes] = useState<string[]>([]);
  const [fetchingGithub, setFetchingGithub] = useState(false);
  const [githubBuildNumber, setGithubBuildNumber] = useState('');

  const fetchGithubDetails = async () => {
    setFetchingGithub(true);
    try {
      const res = await fetch('https://api.github.com/repos/Nohkeyra/Pu/releases/latest');
      if (res.ok) {
        const data = await res.json();
        const tagName = data.tag_name || ''; // e.g. "v1.2.6"
        const cleanVer = tagName.replace(/^v/, ''); // "1.2.6"
        if (cleanVer) {
          setGithubVersion(cleanVer);
          
          // Generate an intelligent build code based on version numbers (e.g., 1.2.6 => 126)
          const cleanDigits = cleanVer.replace(/\./g, '');
          const buildNum = parseInt(cleanDigits, 10) || 126;
          setGithubBuildNumber(String(buildNum));

          // Look for APK in assets
          let foundApk = '';
          if (data.assets && Array.isArray(data.assets)) {
            // Prefer signed-release if available, or any apk
            const apkAsset = data.assets.find((a: any) => a.name && (a.name.endsWith('.apk') || a.name.includes('signed')));
            if (apkAsset) {
              foundApk = apkAsset.browser_download_url;
            }
          }
          
          if (!foundApk) {
            // Fallback construct
            foundApk = `https://github.com/Nohkeyra/Pu/releases/download/${tagName}/app-release-signed.apk`;
          }
          setGithubApkUrl(foundApk);

          // Get release body notes if available
          if (data.body) {
            const lines = data.body
              .split('\n')
              .map((l: string) => l.trim())
              .filter((l: string) => l.length > 0 && (l.startsWith('-') || l.startsWith('*') || /^[0-9]/.test(l)))
              .map((l: string) => l.replace(/^[-*\s0-9.]+\s*/, '').trim());
            if (lines.length > 0) {
              setGithubReleaseNotes(lines);
            } else {
              setGithubReleaseNotes([]);
            }
          } else {
            setGithubReleaseNotes([]);
          }
        }
      }
    } catch (err) {
      console.warn('[AdminUpdatesTab] GitHub fetch error:', err);
    } finally {
      setFetchingGithub(false);
    }
  };

  const loadVersion = async () => {
    setLoading(true);
    try {
      const cfg = await fetchLatestAppVersion();
      setCurrentConfig(cfg);
      setVersion(cfg.latestVersion || CURRENT_APP_VERSION);
      setMinVersion(cfg.minVersion || '1.2.0');
      setBuildNumber(String(cfg.buildNumber || CURRENT_BUILD_NUMBER));
      setApkUrl(cfg.apkUrl || DEFAULT_APK_URL);
      setBundleUrl(cfg.bundleUrl || '');
      setForceUpdate(cfg.forceUpdate || false);
      if (cfg.releaseNotes && cfg.releaseNotes.length > 0) {
        setReleaseNotesRaw(cfg.releaseNotes.join('\n'));
      }
    } catch (err) {
      console.warn('[AdminUpdatesTab] Failed to load config:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVersion();
    fetchGithubDetails();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    await triggerMediumImpact();

    const notesList = releaseNotesRaw
      .split('\n')
      .map((line) => line.trim().replace(/^[0-9]+\.\s*/, ''))
      .filter((line) => line.length > 0);

    setPublishing(true);
    try {
      const payload: Partial<AppVersionConfig> = {
        latestVersion: version.trim(),
        minVersion: minVersion.trim(),
        buildNumber: parseInt(buildNumber, 10) || 125,
        apkUrl: apkUrl.trim(),
        bundleUrl: bundleUrl.trim(),
        releaseNotes: notesList.length > 0 ? notesList : ['Penambahbaikan prestasi dan kestabilan sistem.'],
        forceUpdate,
      };

      const published = await publishAppUpdate(payload, adminToken);
      setCurrentConfig(published);

      toast({
        title: isBM ? 'Siaran kemas kini berjaya!' : 'Update broadcast live!',
        description: isBM 
          ? `Versi ${published.latestVersion} telah disiarkan secara langsung kepada semua pengguna.` 
          : `Version ${published.latestVersion} broadcasted live to all app instances.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: isBM ? 'Gagal menyiarkan kemas kini' : 'Failed to broadcast update',
        description: String(err),
        variant: 'error',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handlePreview = async () => {
    await triggerLightImpact();
    const notesList = releaseNotesRaw
      .split('\n')
      .map((line) => line.trim().replace(/^[0-9]+\.\s*/, ''))
      .filter((line) => line.length > 0);

    const testConfig: AppVersionConfig = {
      latestVersion: version.trim(),
      minVersion: minVersion.trim(),
      buildNumber: parseInt(buildNumber, 10) || 125,
      apkUrl: apkUrl.trim(),
      bundleUrl: bundleUrl.trim(),
      releaseNotes: notesList.length > 0 ? notesList : ['Preview live update dialog.'],
      forceUpdate,
      updatedAt: new Date().toISOString(),
      publishedBy: 'Admin preview'
    };

    if (onPreviewModal) {
      onPreviewModal(testConfig);
    }
  };

  const text = (en: string, bm: string) => (isBM ? bm : en);
  const applyGithubRelease = async () => {
    await triggerLightImpact();
    setVersion(githubVersion);
    setBuildNumber(githubBuildNumber);
    setApkUrl(githubApkUrl);
    if (githubReleaseNotes.length > 0) {
      setReleaseNotesRaw(githubReleaseNotes.map((n, i) => `${i + 1}. ${n}`).join('\n'));
    }
    toast({
      title: text('Form filled in', 'Borang sudah diisi'),
      description: text(`Version ${githubVersion} and its APK link.`, `Versi ${githubVersion} dan pautan APK.`),
      variant: 'success',
    });
  };
  const field = 'grid gap-1.5 text-sm font-semibold';

  return (
    <div className="grid gap-5 py-1">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold">
            {loading
              ? text('Loading…', 'Memuatkan…')
              : currentConfig
                ? text(`Live now: v${currentConfig.latestVersion}`, `Disiarkan sekarang: v${currentConfig.latestVersion}`)
                : text('Live version not available', 'Versi semasa tidak dapat dibaca')}
          </h3>
          {currentConfig && !loading && (
            <p className="mt-0.5 text-sm text-[color:var(--ui-muted)]">
              {[
                formatDay(currentConfig.updatedAt, isBM ? 'bm' : 'en'),
                currentConfig.forceUpdate ? text('Required', 'Wajib') : text('Optional', 'Pilihan'),
                text(`oldest allowed v${currentConfig.minVersion}`, `paling lama v${currentConfig.minVersion}`),
              ].filter(Boolean).join(' · ')}
            </p>
          )}
          {currentConfig && !loading && currentConfig.latestVersion !== CURRENT_APP_VERSION && (
            <p className="mt-0.5 text-sm text-[color:var(--ui-muted)]">
              {text(`This app is v${CURRENT_APP_VERSION}`, `Aplikasi ini v${CURRENT_APP_VERSION}`)}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => { void loadVersion(); void fetchGithubDetails(); }}
          disabled={loading || fetchingGithub}
          aria-label={text('Refresh', 'Muat semula')}
        >
          <RefreshCw className={`size-4 ${loading || fetchingGithub ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
        </Button>
      </div>

      <form onSubmit={handlePublish} className="grid gap-4 border-t border-[var(--ui-border)] pt-4">
        <h4 className="text-base font-semibold">{text('Send out a new version', 'Siarkan versi baharu')}</h4>

        {githubVersion && (
          <Button type="button" variant="outline" className="h-auto whitespace-normal" onClick={() => { void applyGithubRelease(); }}>
            {text(`Fill in from GitHub (v${githubVersion})`, `Isi daripada GitHub (v${githubVersion})`)}
          </Button>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className={field}>
            {text('New version', 'Versi baharu')}
            <Input name="new-version" autoComplete="off" spellCheck={false} value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.2.5" required />
          </label>
          <label className={field}>
            {text('Build number', 'Nombor binaan')}
            <Input name="build-number" autoComplete="off" type="number" inputMode="numeric" value={buildNumber} onChange={(e) => setBuildNumber(e.target.value)} placeholder="125" required />
          </label>
        </div>

        <label className={field}>
          {text('APK link', 'Pautan APK')}
          <Input name="apk-link" autoComplete="off" spellCheck={false} inputMode="url" value={apkUrl} onChange={(e) => setApkUrl(e.target.value)} placeholder="https://…/app-release-signed.apk" required />
        </label>

        <label className={field}>
          {text('What is new, one per line', 'Apa yang baharu, satu setiap baris')}
          <textarea
            name="release-notes"
            value={releaseNotesRaw}
            onChange={(e) => setReleaseNotesRaw(e.target.value)}
            rows={4}
            className="w-full rounded-xl border border-[var(--ui-border)] px-4 py-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-action)]"
          />
        </label>

        <label className={field}>
          {text('Oldest version still allowed', 'Versi paling lama yang dibenarkan')}
          <Input name="oldest-version" autoComplete="off" spellCheck={false} value={minVersion} onChange={(e) => setMinVersion(e.target.value)} placeholder="1.2.0" required />
        </label>

        <label htmlFor="force-update" className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm font-semibold">
          <span>
            {text('Everyone must update', 'Semua orang mesti kemas kini')}
            <span className="block text-xs font-normal text-[color:var(--ui-muted)]">
              {text('The app stays closed until they do.', 'Aplikasi tidak dibuka selagi belum.')}
            </span>
          </span>
          <Switch id="force-update" size="lg" checked={forceUpdate} onCheckedChange={setForceUpdate} aria-label={text('Require this update', 'Wajibkan kemas kini')} />
        </label>

        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-[color:var(--ui-action-text)]">
            {text('Advanced', 'Tetapan lanjut')}
          </summary>
          <label className={field}>
            {text('Capgo bundle link (optional)', 'Pautan pakej Capgo (pilihan)')}
            <Input name="bundle-link" autoComplete="off" spellCheck={false} inputMode="url" value={bundleUrl} onChange={(e) => setBundleUrl(e.target.value)} placeholder="https://…/dist.zip" />
          </label>
        </details>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={handlePreview}>
            {text('Preview', 'Pratonton')}
          </Button>
          <Button type="submit" className="flex-[2_1_10rem]" isLoading={publishing}>
            {publishing ? text('Sending…', 'Menyiarkan…') : text('Send to everyone', 'Siarkan kepada semua')}
          </Button>
        </div>
      </form>
    </div>
  );
}
