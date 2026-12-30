/**
 * The server looks at itself, so a fault reaches the admin's phone without anyone pressing Test.
 * A fault is told once, when it starts; it is told again only if it clears and comes back.
 */
import { getFirestore } from '../firebaseAdmin.js';
import { HEALTH_IDS, runHealthCheck, runHealthChecks, type HealthId, type HealthResult } from './healthChecks.js';
import { notifyOwner, ownerAlertRecipients } from './ownerExceptionAlerts.js';

const EVERY_MS = 6 * 60 * 60_000;
const FIRST_AFTER_MS = 10 * 60_000;
const SECOND_LOOK_MS = 60_000;
/** `alerts` cannot report itself: with no phone registered there is nowhere to send to. */
const WATCHED: HealthId[] = HEALTH_IDS.filter(id => id !== 'alerts');

/** When the database is the fault, its own memory of what was told is out of reach. */
let lastKnown: HealthId[] = [];

const ref = () => getFirestore().collection('meta').doc('health_watch');

export async function watchHealth(
  run = runHealthChecks,
  again = runHealthCheck,
  alert = alertAdmins,
  wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms).unref?.(); }),
): Promise<HealthId[]> {
  let failing: HealthResult[] = (await run(WATCHED)).filter(result => !result.ok);
  const before: HealthId[] = await ref().get().then(snap => snap.data()?.failing || [], () => lastKnown);
  if (failing.some(result => !before.includes(result.id))) {
    // A second look, so that one slow answer does not wake anyone.
    await wait(SECOND_LOOK_MS);
    failing = (await Promise.all(failing.map(result => again(result.id)))).filter(result => !result.ok);
  }
  const fresh = failing.filter(result => !before.includes(result.id));
  if (fresh.length && !(await alert(fresh))) return before;
  lastKnown = failing.map(result => result.id);
  if (fresh.length || lastKnown.length !== before.length) await ref().set({ failing: lastKnown, at: Date.now() }).catch(() => {});
  return lastKnown;
}

async function alertAdmins(failing: HealthResult[]): Promise<boolean> {
  const message = {
    title: 'Wawasan: ada yang tak kena',
    body: `Semak: ${failing.map(result => result.name.bm).join(', ')}. Buka Kesihatan sistem.`,
  };
  let told = false;
  for (const uid of await ownerAlertRecipients()) {
    told = (await notifyOwner(uid, message).catch(() => false)) || told;
  }
  return told;
}

export function startHealthWatch(): () => void {
  let busy = false;
  const tick = () => {
    if (busy) return;
    busy = true;
    void watchHealth()
      .catch(error => console.error('[Health] Watch failed:', error))
      .finally(() => { busy = false; });
  };
  const first = setTimeout(tick, FIRST_AFTER_MS);
  const timer = setInterval(tick, EVERY_MS);
  first.unref?.();
  timer.unref?.();
  return () => { clearTimeout(first); clearInterval(timer); };
}
