const rawApiUrl = import.meta.env.VITE_API_URL;

export const CLIENT_ENV = {
  API_URL: (typeof rawApiUrl === 'string' && rawApiUrl.trim() ? rawApiUrl.trim() : 'http://localhost:5000').replace(/\/+$/, ''),
} as const;
