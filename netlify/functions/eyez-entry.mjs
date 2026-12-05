const routes = new Map([
  ['/eyez', ['MARCHINZ_EYEZ_ORIGIN', '/']],
  ['/eyez-registration', ['MARCHINZ_EYEZ_REGISTRATION_ORIGIN', '/']],
  ['/eyez-registration/2026', ['MARCHINZ_EYEZ_REGISTRATION_ORIGIN', '/2026/']],
  ['/eyez-registration/2026/tokai-op', ['MARCHINZ_EYEZ_REGISTRATION_ORIGIN', '/2026/tokai-op/']],
  ['/eyez-registration/2026/yokohama-final', ['MARCHINZ_EYEZ_REGISTRATION_ORIGIN', '/2026/yokohama-final/']]
]);

// Netlifyは config.path を静的に読むため、式ではなく文字列の配列で書く(2026-12-06 ビルド失敗の修正)。
export const config = {
  path: [
    '/eyez',
    '/eyez-registration',
    '/eyez-registration/2026',
    '/eyez-registration/2026/tokai-op',
    '/eyez-registration/2026/yokohama-final'
  ]
};

export default function enterEyez(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
  const path = new URL(request.url).pathname.replace(/\/$/, '');
  const route = routes.get(path);
  if (!route) return new Response(null, { status: 404 });
  try {
    const [variable, target] = route;
    const origin = new URL(process.env[variable] || '');
    if (origin.protocol !== 'https:' || origin.origin !== origin.href.slice(0, -1) ||
        origin.hostname === 'chatgpt.site' || origin.hostname.endsWith('.chatgpt.site')) throw Error('Unavailable');
    return new Response(null, {
      status: 302,
      headers: { Location: new URL(target, origin).href, 'Cache-Control': 'no-store' }
    });
  } catch {
    return new Response('MarchinZ EYEZは公開の準備中です。', {
      status: 503, headers: { 'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store' }
    });
  }
}
