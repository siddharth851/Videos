const TUNNEL_BACKEND = 'https://trance-communications-deputy-bus.trycloudflare.com';

export function apiUrl(path: string): string {
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
    return `${TUNNEL_BACKEND}${path}`;
  }
  return path;
}
