import { useEffect, useState } from 'react';
import { getAssetUrl } from '@/lib/utils';
import { parseNeonFlow, type NeonFlowPath } from '@/lib/neonFlow';

let pending: Promise<NeonFlowPath[]> | null = null;

/** Loads the traced tubes once per app session. */
export function loadNeonFlow(): Promise<NeonFlowPath[]> {
  if (!pending) {
    pending = fetch(getAssetUrl('/assets/brand/neon/neon_paths.svg'))
      .then(response => {
        if (!response.ok) throw new Error(`neon_paths.svg ${response.status}`);
        return response.text();
      })
      .then(parseNeonFlow)
      .catch(error => {
        pending = null;
        throw error;
      });
  }
  return pending;
}

/** Tubes for the flow, or null until they load (or if they cannot). */
export function useNeonFlowPaths(): NeonFlowPath[] | null {
  const [paths, setPaths] = useState<NeonFlowPath[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadNeonFlow()
      .then(list => { if (alive && list.length) setPaths(list); })
      .catch(error => console.warn('[NeonFlow] Tubes unavailable; the sign lights without the flow.', error));
    return () => { alive = false; };
  }, []);
  return paths;
}
