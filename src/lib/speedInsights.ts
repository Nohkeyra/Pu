/**
 * Vercel Speed Insights loads its script from /_vercel/speed-insights/script.js,
 * a path only Vercel serves. Elsewhere (the Render server, the APK) that path
 * falls through to index.html and the browser refuses it as a script, so the
 * component only renders on a web build that Vercel itself made.
 * The real-stack browser test (e2e-real/built-app.spec.ts) found this.
 */
export function shouldLoadSpeedInsights(options: { isNative: boolean; builtOnVercel: string | undefined }): boolean {
  return !options.isNative && options.builtOnVercel === 'true';
}
