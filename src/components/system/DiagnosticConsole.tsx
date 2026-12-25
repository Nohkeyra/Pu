import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  X, 
  Activity, 
  Smartphone, 
  Wifi, 
  HardDrive, 
  Sliders, 
  Terminal, 
  Check, 
  AlertTriangle,
  Play
} from 'lucide-react';
import { 
  triggerLightImpact, 
  triggerMediumImpact, 
  triggerHeavyImpact, 
  triggerNotification, 
  NotificationType 
} from '@/lib/haptics';
import { useSettings } from '@/context/SettingsContext';
import { Capacitor } from '@capacitor/core';
import { clearTemporaryAppCaches, measureApiLatency } from '@/lib/appDiagnostics';
import { useOverlayAccessibility } from '@/hooks/ui/useOverlayAccessibility';

interface DiagnosticConsoleProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DiagnosticConsole: React.FC<DiagnosticConsoleProps> = ({ isOpen, onClose }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  useOverlayAccessibility({ isOpen, onClose, containerRef: modalRef });
  // 1. Device Hardware telemetry
  const [motion, setMotion] = useState({ alpha: 0, beta: 0, gamma: 0 });
  const [platform, setPlatform] = useState({ name: 'Web Browser', isCapacitor: false, userAgent: '' });
  
  // 2. Storage metrics
  const [storageSize, setStorageSize] = useState<number | null>(null);
  const [cacheCleaned, setCacheCleaned] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  // 3. Network Ping
  const [ping, setPing] = useState<number | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  const [pingFailed, setPingFailed] = useState(false);
  const pingRequest = useRef<AbortController | null>(null);
  const cacheTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const session = useRef({ active: false });

  // 4. Batik playground states connected directly to global SettingsContext
  const { 
    customBatikColor, 
    setCustomBatikColor, 
    batikDensity, 
    setBatikDensity 
  } = useSettings();

  // 5. Retro Terminal Output
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const terminalBottomRef = useRef<HTMLDivElement>(null);

  const addLog = useCallback((msg: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setTerminalLogs((prev) => [...prev.slice(-30), `[${timestamp}] ${msg}`]);
  }, []);

  const calculateStorage = useCallback(() => {
    try {
      let totalChars = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) totalChars += key.length + (localStorage.getItem(key)?.length || 0);
      }
      // Approximate UTF-16 storage only; the browser's actual quota is unknown.
      setStorageSize(Math.round((totalChars * 2) / 1024 * 10) / 10);
    } catch {
      setStorageSize(null);
    }
  }, []);

  const testPing = useCallback(async () => {
    pingRequest.current?.abort();
    const controller = new AbortController();
    pingRequest.current = controller;
    setIsPinging(true);
    setPing(null);
    setPingFailed(false);
    addLog('Measuring API HTTP round-trip...');
    try {
      const duration = await measureApiLatency(controller.signal);
      if (controller.signal.aborted) return;
      setPing(duration);
      addLog(`Latency reply received: ${duration}ms`);
    } catch {
      if (controller.signal.aborted) return;
      setPingFailed(true);
      addLog('API request failed or timed out; latency is unavailable.');
    } finally {
      if (pingRequest.current === controller && !controller.signal.aborted) setIsPinging(false);
    }
  }, [addLog]);

  useEffect(() => {
    if (!isOpen) return;
    const current = { active: true };
    session.current = current;
    setClearingCache(false);
    setCacheCleaned(false);

    // Detect Platform
    const userAgent = navigator.userAgent;
    const isCapacitor = Capacitor.isNativePlatform();
    const name = isCapacitor 
      ? 'Native Android APK (Capacitor)' 
      : /Android/i.test(userAgent) 
      ? 'Mobile Web (Android)' 
      : /iPhone|iPad/i.test(userAgent) 
      ? 'Mobile Web (iOS)' 
      : 'Desktop Web';

    setPlatform({ name, isCapacitor, userAgent });
    addLog(`System Initialised: ${name}`);
    addLog('Attaching Hardware Telemetry Listeners...');

    // Accelerometer / Gyro Listener
    const handleDeviceOrientation = (e: DeviceOrientationEvent) => {
      setMotion({
        alpha: Math.round(e.alpha || 0),
        beta: Math.round(e.beta || 0),
        gamma: Math.round(e.gamma || 0)
      });
    };

    window.addEventListener('deviceorientation', handleDeviceOrientation);

    // Initial storage check
    calculateStorage();

    // Initial Ping
    testPing();

    return () => {
      current.active = false;
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
      pingRequest.current?.abort();
      if (cacheTimer.current) clearTimeout(cacheTimer.current);
    };
  }, [isOpen, addLog, calculateStorage, testPing]);

  // Scroll terminal logs
  useEffect(() => {
    if (terminalBottomRef.current) {
      terminalBottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [terminalLogs]);

  useEffect(() => () => {
    if (cacheTimer.current) clearTimeout(cacheTimer.current);
  }, []);

  const clearAppCache = useCallback(async () => {
    const operation = session.current;
    if (!operation.active) return;
    void triggerHeavyImpact();
    setClearingCache(true);
    try {
      const count = await clearTemporaryAppCaches();
      if (!operation.active) return;
      calculateStorage();
      setCacheCleaned(true);
      addLog(`Cleared temporary responses (${count} browser caches). Drafts, offline requests and sessions preserved.`);
      if (cacheTimer.current) clearTimeout(cacheTimer.current);
      cacheTimer.current = setTimeout(() => setCacheCleaned(false), 2000);
    } catch {
      if (operation.active) addLog('Could not clear temporary caches. Personal data was preserved.');
    } finally {
      if (operation.active) setClearingCache(false);
    }
  }, [calculateStorage, addLog]);

  const triggerDiagnosticHaptic = async (style: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error') => {
    addLog(`Triggering Haptic Pulse: [${style.toUpperCase()}]`);
    if (style === 'light') {
      await triggerLightImpact();
    } else if (style === 'medium') {
      await triggerMediumImpact();
    } else if (style === 'heavy') {
      await triggerHeavyImpact();
    } else if (style === 'success') {
      await triggerNotification(NotificationType.Success);
    } else if (style === 'warning') {
      await triggerNotification(NotificationType.Warning);
    } else if (style === 'error') {
      await triggerNotification(NotificationType.Error);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/75 backdrop-blur-md transition-opacity duration-300">
      <div 
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="diagnostic-console-title"
        tabIndex={-1}
        className="relative w-full max-w-4xl max-h-[94dvh] overflow-hidden rounded-xl border border-[var(--ui-border)] bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex flex-col shadow-2xl"
        style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[color-mix(in_srgb,var(--ui-on-frame)_18%,transparent)] px-3 py-2.5 bg-[var(--ui-frame)] text-[var(--ui-on-frame)]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--ui-on-frame)_10%,transparent)] text-[var(--ui-on-frame)] border border-[color-mix(in_srgb,var(--ui-on-frame)_24%,transparent)]">
              <Terminal className="h-5 w-5 animate-pulse" aria-hidden="true" />
            </div>
            <div>
              <h2 id="diagnostic-console-title" className="text-sm sm:text-base font-semibold tracking-tight flex flex-wrap items-center gap-1.5">
                Restoran Wawasan <span className="text-xs bg-[color-mix(in_srgb,var(--ui-on-frame)_12%,transparent)] text-[var(--ui-on-frame)] border border-[color-mix(in_srgb,var(--ui-on-frame)_24%,transparent)] px-2 py-0.5 rounded-full font-mono uppercase tracking-widest">Secret Console</span>
              </h2>
              <p className="text-xs text-[color-mix(in_srgb,var(--ui-on-frame)_78%,transparent)]">Device diagnostics</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            aria-label="Tutup konsol diagnostik"
            className="rounded-xl p-2 text-[color-mix(in_srgb,var(--ui-on-frame)_78%,transparent)] hover:text-[var(--ui-on-frame)] hover:bg-[color-mix(in_srgb,var(--ui-on-frame)_10%,transparent)] transition-colors touch-target"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content Tabs (Grid) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          
          {/* Main Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            
            {/* System Info */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 space-y-2 shadow-sm">
              <div className="flex items-center gap-1.5 text-[var(--ui-action-text)]">
                <Smartphone className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">Device Matrix</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-[var(--ui-muted)] text-xs block">Operating System</span>
                  <span className="font-semibold text-[var(--ui-ink)]">{platform.name}</span>
                </div>
                <div>
                  <span className="text-[var(--ui-muted)] text-xs block">Gyro Sensors Status</span>
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full ${
                    motion.alpha !== 0 || motion.beta !== 0 || motion.gamma !== 0 
                      ? 'bg-[color-mix(in_srgb,var(--ui-order-status-success)_12%,var(--ui-surface))] text-[var(--ui-order-status-success)] border border-[color-mix(in_srgb,var(--ui-order-status-success)_30%,var(--ui-border))]' 
                      : 'bg-[color-mix(in_srgb,var(--ui-yellow)_14%,var(--ui-surface))] text-[var(--ui-action-text)] border border-[color-mix(in_srgb,var(--ui-yellow)_35%,var(--ui-border))]'
                  }`}>
                    {motion.alpha !== 0 || motion.beta !== 0 || motion.gamma !== 0 ? 'Active Stream' : 'Calibrating / Inactive'}
                  </span>
                </div>
              </div>
            </div>

            {/* Network Latency */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-[var(--ui-action-text)]">
                <Wifi className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">Network Ping</span>
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <span className="text-[var(--ui-muted)] text-xs block">HTTP RTT Connection</span>
                  <span className="text-2xl font-extrabold font-mono text-[var(--ui-action-text)]">
                    {ping !== null ? `${ping}ms` : pingFailed ? 'Unavailable' : '---'}
                  </span>
                </div>
                <button 
                  onClick={testPing} 
                  disabled={isPinging}
                  className="rounded-xl bg-[color-mix(in_srgb,var(--ui-action)_10%,var(--ui-surface))] hover:bg-[color-mix(in_srgb,var(--ui-action)_16%,var(--ui-surface))] text-[var(--ui-action-text)] text-xs px-3 py-1.5 font-semibold transition-all flex items-center gap-1 min-h-[40px] touch-target"
                >
                  <Activity className={`h-3 w-3 ${isPinging ? 'animate-spin' : ''}`} />
                  Test Latency
                </button>
              </div>
            </div>

            {/* Local Storage Metrics */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-[var(--ui-action-text)]">
                <HardDrive className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">Local App Data</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--ui-muted)]">Estimated localStorage size</span>
                  <span className="font-mono text-[var(--ui-ink)]">{storageSize !== null ? `${storageSize} KB` : 'Unavailable'}</span>
                </div>
                <button 
                  onClick={clearAppCache}
                  disabled={clearingCache}
                  className="w-full justify-center rounded-xl bg-[color-mix(in_srgb,var(--ui-danger)_10%,var(--ui-surface))] hover:bg-[color-mix(in_srgb,var(--ui-danger)_17%,var(--ui-surface))] text-[var(--ui-danger)] border border-[color-mix(in_srgb,var(--ui-danger)_28%,var(--ui-border))] text-xs font-semibold py-1.5 transition-colors flex items-center gap-1.5 min-h-[44px] touch-target"
                >
                  {cacheCleaned ? (
                    <>
                      <Check className="h-3 w-3" />
                      Cleaned!
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3 w-3" />
                      Wipe Temporary Cache
                    </>
                  )}
                </button>
              </div>
            </div>

          </div>

          {/* Core Playground: Haptic pulses & Telemetry stream */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            
            {/* Live Gyro Telemetry Stream */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 space-y-3 shadow-sm">
              <h3 className="text-xs sm:text-sm font-semibold tracking-tight text-[var(--ui-ink)] flex items-center gap-1.5 border-b border-[var(--ui-border)] pb-1.5">
                <Activity className="h-4 w-4 text-[var(--ui-action-text)] animate-pulse" /> Live Telemetry Coordinates
              </h3>
              
              <div className="grid grid-cols-3 gap-1.5">
                <div className="rounded-md bg-[var(--ui-raised)] border border-[var(--ui-border)] p-2 text-center">
                  <span className="text-xs uppercase tracking-wider text-[var(--ui-muted)] block mb-1">Alpha (Z)</span>
                  <span className="text-lg font-bold font-mono text-[var(--ui-action-text)]">{motion.alpha}°</span>
                </div>
                <div className="rounded-xl bg-[var(--ui-raised)] border border-[var(--ui-border)] p-3 text-center">
                  <span className="text-xs uppercase tracking-wider text-[var(--ui-muted)] block mb-1">Beta (X)</span>
                  <span className="text-xl font-bold font-mono text-[var(--ui-action-text)]">{motion.beta}°</span>
                </div>
                <div className="rounded-xl bg-[var(--ui-raised)] border border-[var(--ui-border)] p-3 text-center">
                  <span className="text-xs uppercase tracking-wider text-[var(--ui-muted)] block mb-1">Gamma (Y)</span>
                  <span className="text-xl font-bold font-mono text-[var(--ui-action-text)]">{motion.gamma}°</span>
                </div>
              </div>

              {/* Graphic Plotter */}
              <div className="relative min-h-[76px] rounded-md bg-[var(--ui-raised)] border border-[var(--ui-border)] overflow-hidden flex flex-col">
                <div className="absolute inset-0 bg-grid opacity-[0.03]" aria-hidden="true" />
                {/* Simulated Oscilloscope Wave */}
                <div
                  className="relative z-10 flex min-h-[52px] flex-1 items-center justify-between gap-1 px-4 pt-2"
                  role="img"
                  aria-label="Live device orientation waveform illustration"
                >
                  {Array.from({ length: 28 }).map((_, i) => {
                    const amp = Math.sin((i + motion.beta) * 0.4) * Math.cos((i + motion.gamma) * 0.3);
                    const scale = Math.abs(amp) * 100;
                    return (
                      <div
                        key={i}
                        className="w-1 shrink-0 rounded-full bg-[var(--ui-action)]/70 transition-all duration-200"
                        style={{ height: `${Math.max(4, scale)}%` }}
                      />
                    );
                  })}
                </div>
                <span className="relative z-10 self-end px-3 pb-1 text-xs font-mono uppercase tracking-[0.16em] leading-4 text-[var(--ui-muted)]">
                  Orientation illustration
                </span>
              </div>
            </div>

            {/* APK Native Haptic Tester */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 space-y-4 shadow-sm">
              <h3 className="text-sm font-semibold tracking-tight text-[var(--ui-ink)] flex items-center gap-2 border-b border-[var(--ui-border)] pb-2">
                <Sliders className="h-4 w-4 text-[var(--ui-action-text)]" /> Phone Vibration Playground (Capacitor)
              </h3>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button 
                  onClick={() => triggerDiagnosticHaptic('light')}
                  className="flex items-center gap-1.5 justify-center rounded-xl bg-[var(--ui-raised)] hover:bg-[color-mix(in_srgb,var(--ui-raised)_70%,var(--ui-border))] border border-[var(--ui-border)] text-xs font-semibold py-2 transition-all text-[var(--ui-ink)] min-h-[44px] touch-target"
                >
                  <Play className="h-3.5 w-3.5 text-[var(--ui-action-text)]" /> Light Tap
                </button>
                <button 
                  onClick={() => triggerDiagnosticHaptic('medium')}
                  className="flex items-center gap-2 justify-center rounded-xl bg-[var(--ui-raised)] hover:bg-[color-mix(in_srgb,var(--ui-raised)_70%,var(--ui-border))] border border-[var(--ui-border)] text-xs font-semibold py-2.5 transition-all text-[var(--ui-ink)] min-h-[44px] touch-target"
                >
                  <Play className="h-3.5 w-3.5 text-[var(--ui-action-text)]" /> Medium Tap
                </button>
                <button 
                  onClick={() => triggerDiagnosticHaptic('heavy')}
                  className="flex items-center gap-2 justify-center rounded-xl bg-[var(--ui-raised)] hover:bg-[color-mix(in_srgb,var(--ui-raised)_70%,var(--ui-border))] border border-[var(--ui-border)] text-xs font-semibold py-2.5 transition-all text-[var(--ui-ink)] min-h-[44px] touch-target"
                >
                  <Play className="h-3.5 w-3.5 text-[var(--ui-action-text)]" /> Heavy Tap
                </button>
                <button 
                  onClick={() => triggerDiagnosticHaptic('success')}
                  className="flex items-center gap-2 justify-center rounded-xl bg-[color-mix(in_srgb,var(--ui-order-status-success)_10%,var(--ui-surface))] hover:bg-[color-mix(in_srgb,var(--ui-order-status-success)_16%,var(--ui-surface))] border border-[color-mix(in_srgb,var(--ui-order-status-success)_30%,var(--ui-border))] text-xs font-semibold py-2.5 transition-all text-[var(--ui-order-status-success)] min-h-[44px] touch-target"
                >
                  <Check className="h-3.5 w-3.5" /> Success Pulse
                </button>
                <button 
                  onClick={() => triggerDiagnosticHaptic('warning')}
                  className="flex items-center gap-2 justify-center rounded-xl bg-[color-mix(in_srgb,var(--ui-yellow)_14%,var(--ui-surface))] hover:bg-[color-mix(in_srgb,var(--ui-yellow)_20%,var(--ui-surface))] border border-[color-mix(in_srgb,var(--ui-yellow)_35%,var(--ui-border))] text-xs font-semibold py-2.5 transition-all text-[var(--ui-action-text)] min-h-[44px] touch-target"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Warning Pulse
                </button>
                <button 
                  onClick={() => triggerDiagnosticHaptic('error')}
                  className="flex items-center gap-2 justify-center rounded-xl bg-[color-mix(in_srgb,var(--ui-danger)_10%,var(--ui-surface))] hover:bg-[color-mix(in_srgb,var(--ui-danger)_16%,var(--ui-surface))] border border-[color-mix(in_srgb,var(--ui-danger)_30%,var(--ui-border))] text-xs font-semibold py-2.5 transition-all text-[var(--ui-danger)] min-h-[44px] touch-target"
                >
                  <X className="h-3.5 w-3.5" /> Error Pulse
                </button>
              </div>
            </div>

          </div>

          {/* Interactive Batik Builder Sandbox */}
          <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 space-y-4 shadow-sm">
            <h3 className="text-sm font-semibold tracking-tight text-[var(--ui-ink)] flex items-center gap-2 border-b border-[var(--ui-border)] pb-2">
              <Sliders className="h-4 w-4 text-[var(--ui-action-text)]" /> Dynamic Batik Matrix Preview Playground
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <div>
                  <label htmlFor="diag-batik-color" className="text-xs text-[var(--ui-muted)] block mb-1">Kunyit Accent Shade Controller</label>
                  <div className="flex gap-2">
                    <select
                      id="diag-batik-color"
                      aria-label="Warna aksen batik"
                      value={customBatikColor}
                      onChange={e => {
                        setCustomBatikColor(e.target.value);
                        addLog(`Batik palette accent: ${e.target.value}`);
                      }}
                      className="rounded-xl bg-[var(--ui-surface)] text-[var(--ui-ink)] border border-[var(--ui-border)] h-9 px-2.5 text-xs flex-1"
                    >
                      <option value="orange">Orange</option>
                      <option value="yellow">Yellow</option>
                      <option value="green">Green</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="diag-batik-density" className="text-xs text-[var(--ui-muted)] block mb-1">Matrix Pattern Grid Density: {batikDensity}x{batikDensity}</label>
                  <input 
                    id="diag-batik-density"
                    aria-label={`Ketumpatan corak matriks: ${batikDensity} kali ${batikDensity}`}
                    type="range" 
                    min="2" 
                    max="10" 
                    value={batikDensity}
                    onChange={(e) => {
                      setBatikDensity(parseInt(e.target.value));
                      addLog(`Custom matrix grid set to: ${e.target.value}x${e.target.value}`);
                    }}
                    className="w-full accent-gold h-1.5 bg-[var(--ui-raised)] rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              </div>

              {/* Dynamic Render Screen */}
              <div className="rounded-xl bg-black/60 border border-white/5 flex items-center justify-center p-4 min-h-[104px] relative overflow-hidden">
                <div className="absolute inset-0 opacity-[0.15] grid gap-2" style={{ 
                  gridTemplateColumns: `repeat(${batikDensity}, minmax(0, 1fr))`,
                  padding: '12px'
                }}>
                  {Array.from({ length: batikDensity * batikDensity }).map((_, i) => (
                    <div 
                      key={i} 
                      className="aspect-square rounded-md border transform rotate-45 transition-all duration-300"
                      style={{ 
                        borderColor: `var(--ui-${customBatikColor})`,
                        background: i % 2 === 0 ? `color-mix(in srgb, var(--ui-${customBatikColor}) 12%, transparent)` : 'transparent'
                      }}
                    />
                  ))}
                </div>
                <div className="relative text-center z-10 px-4 py-2 bg-black/80 rounded-xl border border-white/10">
                  <span className="text-xs font-mono font-bold tracking-wider uppercase text-[var(--ui-yellow)]">Procedural Batik Matrix</span>
                </div>
              </div>
            </div>
          </div>

          {/* Retro Diagnostic Log Terminal */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--ui-muted)]">
              <span className="flex items-center gap-1"><Terminal className="h-3 w-3" /> System Logs (Console Terminal)</span>
              <button 
                onClick={() => setTerminalLogs([])}
                aria-label="Kosongkan log terminal"
                className="text-[var(--ui-action-text)] hover:underline transition-colors"
              >
                Clear Screen
              </button>
            </div>
            <div className="h-28 min-h-28 max-h-40 overflow-y-auto overscroll-contain rounded-xl border border-[#51463d] bg-[#11100f] p-3 font-mono text-xs text-emerald-300 shadow-inner space-y-1 scrollbar-thin sm:h-32">
              {terminalLogs.length === 0 ? (
                <p className="text-white/70 italic">Terminal is running. Perform operations above to stream telemetry logs.</p>
              ) : (
                terminalLogs.map((log, i) => (
                  <p key={i} className="leading-relaxed">
                    <span className="text-gold">&gt;</span> {log}
                  </p>
                ))
              )}
              <div ref={terminalBottomRef} />
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="flex justify-between items-center border-t border-[color-mix(in_srgb,var(--ui-on-frame)_18%,transparent)] px-3 py-2 bg-[var(--ui-frame)] text-xs text-[color-mix(in_srgb,var(--ui-on-frame)_82%,transparent)] font-mono">
          <span>Local diagnostics</span>
          <span className="hidden sm:inline">Malaysian Heritage Food Tech Suite</span>
        </div>
      </div>
    </div>
  );
};
