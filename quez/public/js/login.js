const msg = document.getElementById('msg');
const cfg = await (await fetch('/api/config')).json();
document.getElementById('ver').textContent = `ver. ${cfg.version}`;
if (cfg.devLogin) {
  const f = document.getElementById('dev');
  f.hidden = false;
  f.addEventListener('submit', (e) => { e.preventDefault(); location.href = `/auth/dev?email=${encodeURIComponent(f.email.value)}`; });
}
if (cfg.googleClientId) {
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.onload = () => {
    google.accounts.id.initialize({
      client_id: cfg.googleClientId,
      callback: async ({ credential }) => {
        msg.textContent = '確認中…';
        const r = await fetch('/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok) location.href = '/';
        else msg.textContent = j.error || 'ログインできませんでした';
      },
    });
    google.accounts.id.renderButton(document.getElementById('gsi'), { theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'ja' });
  };
  document.head.appendChild(s);
} else if (!cfg.devLogin) {
  msg.textContent = 'ログインの設定（GOOGLE_CLIENT_ID）がまだです。';
}
