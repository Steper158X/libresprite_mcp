export const PREVIEW_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LibreSprite MCP Preview</title>
<style>
  :root { --bg:#16161c; --panel:#20202a; --text:#e6e6ef; --muted:#8a8aa0; --ok:#4ade80; --off:#f59e0b; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:14px/1.4 system-ui, sans-serif; min-height:100vh; display:flex; flex-direction:column; }
  header { display:flex; gap:12px; align-items:center; padding:12px 16px; background:var(--panel); flex-wrap:wrap; }
  h1 { font-size:15px; margin:0; font-weight:600; }
  .pill { padding:2px 10px; border-radius:999px; font-size:12px; background:#2c2c38; color:var(--muted); }
  .pill.live { background:rgba(74,222,128,.15); color:var(--ok); }
  .pill.offline { background:rgba(245,158,11,.15); color:var(--off); }
  main { flex:1; display:flex; align-items:center; justify-content:center; padding:16px; }
  .stage { background-color:#bbb; background-image:linear-gradient(45deg,#999 25%,transparent 25%),linear-gradient(-45deg,#999 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#999 75%),linear-gradient(-45deg,transparent 75%,#999 75%); background-size:16px 16px; background-position:0 0,0 8px,8px -8px,-8px 0; line-height:0; box-shadow:0 8px 32px rgba(0,0,0,.5); }
  img { image-rendering:pixelated; display:block; max-width:min(92vw, 1024px); max-height:78vh; }
  .empty { color:var(--muted); }
  footer { padding:8px 16px; color:var(--muted); font-size:12px; }
</style>
</head>
<body>
<header>
  <h1>LibreSprite MCP</h1>
  <span id="conn" class="pill">connecting…</span>
  <span id="mode" class="pill">–</span>
  <span id="info" class="pill">no sprite yet</span>
</header>
<main><div id="stage" class="empty">Waiting for the first drawing…</div></main>
<footer id="foot">Updates after every drawing tool call.</footer>
<script>
  const conn = document.getElementById('conn');
  const mode = document.getElementById('mode');
  const info = document.getElementById('info');
  const stage = document.getElementById('stage');
  const foot = document.getElementById('foot');
  let img = null;
  function setConn(s) {
    conn.textContent = s.connected ? 'LibreSprite connected' : 'LibreSprite not connected';
    conn.className = 'pill ' + (s.connected ? 'live' : 'offline');
  }
  const es = new EventSource('/events');
  es.addEventListener('status', (e) => setConn(JSON.parse(e.data)));
  es.addEventListener('frame', (e) => {
    const f = JSON.parse(e.data);
    if (!img) { stage.textContent = ''; stage.className = 'stage'; img = new Image(); stage.appendChild(img); }
    img.src = 'data:image/png;base64,' + f.png;
    const scale = Math.max(1, Math.floor(Math.min(1024 / f.width, (innerHeight * 0.75) / f.height)));
    img.style.width = (f.width * scale) + 'px';
    img.style.height = (f.height * scale) + 'px';
    mode.textContent = f.mode === 'live' ? 'live (in LibreSprite)' : 'offline file';
    mode.className = 'pill ' + (f.mode === 'live' ? 'live' : 'offline');
    info.textContent = f.width + '×' + f.height + ' · frame ' + f.frame + '/' + f.frames;
    foot.textContent = 'Last tool: ' + f.tool + ' · ' + new Date(f.ts).toLocaleTimeString();
  });
  es.onerror = () => { conn.textContent = 'MCP server stopped'; conn.className = 'pill'; };
</script>
</body>
</html>
`;
