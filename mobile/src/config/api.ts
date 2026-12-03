const configuredUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
export const API_BASE_URL = (configuredUrl || 'https://my-music-app-xi-lime.vercel.app').replace(/\/+$/, '');
