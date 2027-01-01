/**
 * Guard the deployment contracts without requiring Docker or provider credentials.
 * These checks do not substitute for a real image build.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('one canonical Compose entrypoint targets a real production image stage', () => {
  for (const obsolete of ['compose.yaml', 'compose.yml', 'compose.debug.yaml']) {
    assert.equal(fs.existsSync(path.join(root, obsolete)), false, `Conflicting Compose file: ${obsolete}`);
  }
  const compose = read('docker-compose.yml');
  const dockerfile = read('Dockerfile');
  const target = compose.match(/^\s+target:\s+([\w-]+)\s*$/m)?.[1];
  assert.ok(target, 'Expected an explicit Compose build target');
  const stages = [...dockerfile.matchAll(/^FROM\s+\S+\s+AS\s+([\w-]+)\s*$/gim)].map((match) => match[1]);
  assert.ok(stages.includes(target), `Unknown Docker build stage: ${target}`);
  assert.match(dockerfile, /^CMD\s+\["node",\s*"server-dist\/server\.cjs"\]\s*$/m);
  assert.match(dockerfile, /^USER node\s*$/m);
});

test('frontend-only hosting does not redundantly bundle the backend', () => {
  const { scripts } = JSON.parse(read('package.json'));
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.buildCommand.split(';').at(-1).trim(), 'npm run build:web');
  assert.equal(scripts['build:web'], 'vite build');
  assert.match(scripts['build:server'], /--outfile=server-dist\/server\.cjs/);
  assert.equal(scripts.build, 'npm run build:web && npm run build:server');
  assert.equal(scripts['build:prod'], 'npm run build');
});

test('Vercel deploys main only, so branch pushes cannot use up the daily deployment limit', () => {
  // The free plan allows 100 deployments a day. On 2026-12-25 branch previews used 72 of
  // the last 100 and v1.3.472 could not reach the live site.
  const { git } = JSON.parse(read('vercel.json'));
  assert.deepEqual(git.deploymentEnabled, { '**': false, main: true });
});

test('Nginx invoice preview limit matches the dedicated Express JSON parser', () => {
  const nginx = read('nginx/nginx.conf');
  const parsers = read('server/bodyParsers.ts');
  const proxyLimit = nginx.match(/location\s+=\s+\/api\/admin\/invoice-email-preview\s*\{[^}]*client_max_body_size\s+(\d+)m;/s)?.[1];
  // The admin session is checked before this parser reads the body (audit M11).
  const parserLimit = parsers.match(/app\.post\('\/api\/admin\/invoice-email-preview',\s*verifyAdminToken,\s*express\.json\(\{\s*limit:\s*'(\d+)mb'/)?.[1];
  assert.ok(proxyLimit && parserLimit, 'Missing dedicated invoice preview limit');
  assert.equal(Number(proxyLimit), Number(parserLimit));
});

test('Vercel API proxy sends the shared secret from an env var, never a literal', () => {
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.rewrites, undefined, 'Use routes only, so the API route keeps its header transform');
  const apiRoute = vercel.routes.find((route) => route.src === '/api/(.*)');
  assert.equal(apiRoute.dest, 'https://restoran-wawasan-bio.onrender.com/api/$1');
  const secret = apiRoute.transforms.find((t) => t.target?.key === 'x-wawasan-proxy-secret');
  assert.deepEqual(
    { type: secret.type, op: secret.op, args: secret.args, env: secret.env },
    { type: 'request.headers', op: 'set', args: '$WEB_PROXY_SECRET', env: ['WEB_PROXY_SECRET'] },
  );
  const routeOrder = vercel.routes.map((route) => route.handle ?? route.src);
  assert.deepEqual(routeOrder, ['/(.*)', '/map/(.*)', '/api/(.*)', 'filesystem', '/(.*)']);
  assert.equal(vercel.routes.at(-1).dest, '/index.html');
});

test('Vercel sends frame-ancestors for every page, the one CSP part a <meta> tag cannot carry', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const [headerRoute] = vercel.routes;
  assert.equal(headerRoute.src, '/(.*)');
  assert.equal(headerRoute.continue, true, 'The header route must fall through to the API proxy and the files');
  assert.equal(headerRoute.dest, undefined);
  // Kept in step with VERCEL_FRAME_ANCESTORS_HEADER in server/contentSecurityPolicy.ts.
  assert.deepEqual(headerRoute.headers, {
    'Content-Security-Policy': "frame-ancestors 'self'",
    // Same values Render sends (PERMISSIONS_POLICY, REFERRER_POLICY in that file; audit L11).
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)',
    'X-Content-Type-Options': 'nosniff',
  });
});
