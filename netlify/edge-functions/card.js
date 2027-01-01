// 共有リンクのカード(タイトル・絵)を、リンク先ごとに差し替える。中身の表は cards/(scripts/build_cards.py が作る)。
// 表に無いリンクと、途中の失敗は、元のページをそのまま返す。
export function shard(key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) >>> 0;
  return h % 64;
}
export function keyOf(url) {
  const q = url.searchParams;
  const list = url.pathname.startsWith("/shows") ? [["s", "s:", ""], ["e", "e:", ""]] : [["m", "m:", "#videos"], ["o", "o:", "#videos"], ["ev", "v:", "#top"]];
  for (const [p, k, hash] of list) if (q.get(p)) return { key: k + q.get(p), hash };
  return null;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export function rewrite(html, card) {
  const set = (h, attr, value) => h.replace(new RegExp('<meta\\b[^>]*?(?:property|name)="' + attr + '"[^>]*>'), (tag) => tag.replace(/content="[^"]*"/, () => 'content="' + esc(value) + '"'));
  const title = card.title + "｜MarchinZ";
  html = html.replace(/<title>[^<]*<\/title>/, () => "<title>" + esc(title) + "</title>");
  for (const [a, v] of [["og:title", title], ["twitter:title", title], ["og:description", card.desc], ["twitter:description", card.desc], ["description", card.desc], ["og:url", card.url]]) html = set(html, a, v);
  if (card.image) {
    for (const [a, v] of [["og:image", card.image], ["twitter:image", card.image], ["og:image:alt", card.title], ["og:image:width", card.w], ["og:image:height", card.h]]) html = set(html, a, v);
  }
  return html;
}
// 返事が来ない時に、ページまで止めない
const limit = (ms) => ({ signal: AbortSignal.timeout(ms) });
async function picture(v) {
  if (!v) return null;
  if (v.startsWith("https://")) return { image: v, w: v.includes("maxres") ? 1280 : 480, h: v.includes("maxres") ? 720 : 360 };
  const big = "https://i.ytimg.com/vi/" + v + "/maxresdefault.jpg";
  const ok = await fetch(big, { method: "HEAD", ...limit(800) }).then((r) => r.ok, () => false);
  return ok ? { image: big, w: 1280, h: 720 } : { image: "https://i.ytimg.com/vi/" + v + "/hqdefault.jpg", w: 480, h: 360 };
}
export default async (request, context) => {
  const url = new URL(request.url);
  const k = keyOf(url);
  if (!k || request.method !== "GET") return;
  const read = async (key) => (await (await fetch(new URL("/cards/" + shard(key) + ".json", url), limit(1500))).json())[key];
  let row = await read(k.key);
  // 秒がずれた動画のリンクは、動画だけの分を使う
  if (!row && /^m:[\w-]{11}\./.test(k.key)) row = await read(k.key.slice(0, 13));
  if (!row) return;
  const res = await context.next();
  if (res.status !== 200 || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  const card = { title: row[0], desc: row[1], url: url.origin + url.pathname + url.search + k.hash, ...(await picture(row[2])) };
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.delete("etag");
  return new Response(rewrite(await res.text(), card), { status: 200, headers });
};
export const config = { path: ["/", "/index.html", "/shows/", "/shows/index.html"], method: "GET", onError: "bypass" };
