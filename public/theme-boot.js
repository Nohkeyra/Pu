// Startup guard, loaded as a plain (non-module) script before the app bundle so it
// runs first. It lives in its own file, not inline in index.html, because the
// Content-Security-Policy allows no inline script (server/contentSecurityPolicy.ts).
// Served with no-cache (server.ts, Vercel's default for public files) so a change
// reaches browsers on the next load.
// Set the persisted theme before React mounts to prevent a palette flash.
(function () {
  var mode = 'dark';
  // The finance office's page is paper white, like the mail it comes from (src/main.tsx).
  var isFinancePage = /^#\/kewangan(\?|$)/.test(location.hash);
  try {
    var choice = localStorage.getItem('app_theme');
    var followsPhone = choice === 'system' && window.matchMedia && !window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (choice === 'light' || followsPhone) mode = 'light';
  } catch (_) {}
  if (isFinancePage) mode = 'light';
  document.documentElement.classList.add(mode);
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', mode === 'dark' ? '#211A19' : '#FFF8EC');
})();
// Startup failure must remain legible even when the bundle cannot load.
// Never interpolate an exception message into innerHTML.
window.addEventListener('error', function (event) {
  var root = document.getElementById('root');
  if (!root || root.childElementCount !== 0) return;
  var wrapper = document.createElement('section');
  wrapper.style.cssText = 'min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:system-ui,sans-serif;background:var(--ui-canvas,#211A19);color:var(--ui-ink,#FFB02E)';
  var heading = document.createElement('h1');
  heading.textContent = 'App failed to start';
  heading.style.cssText = 'font-size:18px;font-weight:700;margin:0 0 8px';
  var details = document.createElement('pre');
  details.textContent = (event.message || 'Unknown error') + (event.filename ? ('\n' + event.filename + ':' + event.lineno) : '');
  details.style.cssText = 'font-size:12px;text-align:left;max-width:100%;overflow:auto;white-space:pre-wrap;word-break:break-word;border:1px solid var(--ui-border,#FFB02E);border-radius:12px;padding:12px;background:var(--ui-surface,#211A19);color:inherit';
  wrapper.append(heading, details);
  root.replaceChildren(wrapper);
});
