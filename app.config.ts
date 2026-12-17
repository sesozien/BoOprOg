import appJson from './app.json';

export default {
  ...appJson.expo,
  owner: 'mrbo0s-team',
  extra: {
    eas: {
      projectId: '30a5a098-9d49-488b-b769-c7595d62f5f0',
    },
  },
  plugins: [...(appJson.expo.plugins || []), 'expo-asset'],
  logoUrl: 'https://raw.githubusercontent.com/sesozien/BoOprOg/main/assets/logo.png',
};
