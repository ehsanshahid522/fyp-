import { Platform } from 'react-native';

const ENV_API_URL = process.env.EXPO_PUBLIC_API_URL;

export const API_URL =
  ENV_API_URL ||
  Platform.select({
    android: 'http://192.168.10.6:5000/api',
    ios: 'http://localhost:5000/api',
    default: 'http://192.168.10.6:5000/api',
  });