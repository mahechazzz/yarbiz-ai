import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.yarbiz.ai',
  appName: 'Yarbiz AI',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#0a0d14',
  },
  plugins: {
    Preferences: {},
  },
};

export default config;
