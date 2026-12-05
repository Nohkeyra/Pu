/// <reference types="@capacitor-firebase/authentication" />
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.wawasanpakusop.app',
  appName: 'Wawasan Pak Usop',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    FirebaseAuthentication: {
      // Email/password and Firestore already use Firebase JS Auth. Native Google
      // only provides the OAuth token; JS sign-in/linking keeps a single UID.
      skipNativeAuth: true,
      providers: ['google.com']
    },
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: '',
      autoDeleteFailed: true,
      resetWhenUpdate: false
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#00000000'
    },
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: false,
      launchFadeOutDuration: 200,
      backgroundColor: '#211A19',
      androidScaleType: 'CENTER_CROP',
      splashFullScreen: true,
      splashImmersive: true,
      androidSpinnerStyle: 'large',
      showSpinner: false,
      spinnerColor: '#FFB02E'
    },
    LocalNotifications: {
      // White "W" silhouette in res/drawable; without it Android shows a
      // generic info icon in the status bar.
      smallIcon: 'ic_stat_wawasan',
      iconColor: '#FF6B00'
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"]
    },
    Keyboard: {
      resize: 'body',
      style: 'dark',
      resizeOnFullScreen: true
    }
  }
};

export default config;
