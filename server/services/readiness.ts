/** Probe readiness without exposing credentials, topology or internal exceptions. */
export async function checkReadiness(probe: () => Promise<unknown>, timeoutMs = 2000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([probe(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Readiness timeout')), timeoutMs);
    })]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
