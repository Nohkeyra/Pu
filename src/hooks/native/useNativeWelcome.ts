import { useState } from 'react';

// A new WebView session must show the welcome, even on an existing install.
// Unlike localStorage or Capacitor Preferences, this marker is not durable.
const WELCOME_SESSION_KEY = 'wawasan_native_welcome_completed_session_v1';

type WelcomeStage = 'welcome' | 'complete';

function readSessionCompletion(): boolean {
  try {
    return sessionStorage.getItem(WELCOME_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useNativeWelcome(enabled: boolean) {
  const [stage, setStage] = useState<WelcomeStage>(() =>
    enabled && !readSessionCompletion() ? 'welcome' : 'complete'
  );

  const completeWelcome = () => {
    if (!enabled) return;
    try {
      sessionStorage.setItem(WELCOME_SESSION_KEY, 'true');
    } catch (error) {
      // Storage failure must not trap the user on the welcome screen.
      console.warn('Could not save native welcome for this session:', error);
    }
    setStage('complete');
  };

  // Native foreground/resume events do not reset this state. A same-session
  // reload also retains completion; a new WebView session starts fresh.
  return { stage, completeWelcome };
}
