const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

// Transporte genérico: el renderer hace todo el parseo de Yahoo.
ipcMain.handle('get', async (_e, url) => {
  if (!/^https:\/\/query[12]\.finance\.yahoo\.com\//.test(url)) return { status: 400, data: null };
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    const txt = await r.text();
    let data = null; try { data = JSON.parse(txt); } catch {}
    return { status: r.status, data };
  } catch (e) { return { status: 0, error: e.message }; }
});

// Modo depuración: --shot=400x850[:salida.png] abre a ese tamaño, captura y sale.
const shotArg = process.argv.find(a => a.startsWith('--shot='));

app.whenReady().then(async () => {
  let w = 1400, h = 860, out;
  if (shotArg) { const v = shotArg.slice(7), i = v.indexOf(':'); [w, h] = (i < 0 ? v : v.slice(0, i)).split('x').map(Number); out = i < 0 ? null : v.slice(i + 1); }
  const win = new BrowserWindow({
    width: w, height: h, minWidth: 360, minHeight: 500, backgroundColor: '#0b0f14', title: 'Mr. Market', icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true, show: !shotArg, useContentSize: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  win.loadFile(path.join(__dirname, 'www', 'index.html'), shotArg ? { query: { shot: '1' } } : undefined);
  if (shotArg) {
    win.webContents.on('console-message', (_e, level, msg, line, src) => { if (level >= 2) console.log('[renderer]', msg, src + ':' + line); });
    const view = process.argv.find(a => a.startsWith('--view='));
    // --inject=estado.json: prueba de migración. Guarda el estado real, inyecta el de prueba, recarga y al final lo restaura.
    const inj = process.argv.find(a => a.startsWith('--inject='));
    let restore = null;
    if (inj) {
      const blob = fs.readFileSync(inj.slice(9), 'utf8');
      await new Promise(r => win.webContents.once('did-finish-load', r));
      restore = await win.webContents.executeJavaScript(`(() => { const o = localStorage.getItem('bolsa.v2'); localStorage.setItem('bolsa.v2', ${JSON.stringify(blob)}); return o; })()`);
      win.webContents.reload();
    }
    const restoreState = () => restore === null && !inj ? null : win.webContents.executeJavaScript(
      restore == null ? `localStorage.removeItem('bolsa.v2')` : `localStorage.setItem('bolsa.v2', ${JSON.stringify(restore)})`);
    win.webContents.once('did-finish-load', () => {
      if (view) win.webContents.executeJavaScript(`window.App && App.debugView && App.debugView(${JSON.stringify(view.slice(7))})`);
      setTimeout(async () => {
        const sc = process.argv.find(a => a.startsWith('--scroll='));
        if (sc) { await win.webContents.executeJavaScript(`(() => { const e = document.querySelector('.sheet .detail-scroll, .sheet > .col, .sheet > .tx-form') || document.querySelector('.view.on .scroll-area, .view.on .page'); if (e) e.scrollTop = ${+sc.slice(9)}; })()`); await new Promise(r => setTimeout(r, 600)); }
        const img = await win.webContents.capturePage();
        fs.writeFileSync(out || path.join(app.getPath('temp'), 'bolsa-shot.png'), img.toPNG());
        if (inj) await restoreState();
        app.quit();
      }, +(process.argv.find(a => a.startsWith('--wait='))?.slice(7) || 7000));
    });
  }
});
app.on('window-all-closed', () => app.quit());
