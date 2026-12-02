// Genera los PNG del icono a partir de www/icon.svg.  Uso: npx electron tools/make-icons.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'www', 'icon.svg'), 'utf8');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');
const dens = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };

const targets = [{ file: path.join(root, 'build', 'icon.png'), size: 256, shape: 'square' }];
for (const [d, s] of Object.entries(dens)) {
  targets.push({ file: path.join(res, `mipmap-${d}`, 'ic_launcher.png'), size: s, shape: 'square' });
  targets.push({ file: path.join(res, `mipmap-${d}`, 'ic_launcher_round.png'), size: s, shape: 'round' });
}

// Se dibuja en un canvas dentro de la página (con recorte redondeado) y se devuelve como PNG base64.
const render = (size, shape) => `new Promise((ok, ko) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = ${size};
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.beginPath();
    if ('${shape}' === 'round') g.arc(${size} / 2, ${size} / 2, ${size} / 2, 0, Math.PI * 2);
    else g.roundRect(0, 0, ${size}, ${size}, ${size} * 0.22);
    g.clip(); g.drawImage(img, 0, 0, ${size}, ${size});
    ok(c.toDataURL('image/png').split(',')[1]);
  };
  img.onerror = () => ko('svg');
  img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
})`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<html></html>');
  for (const t of targets) {
    const b64 = await win.webContents.executeJavaScript(render(t.size, t.shape));
    fs.mkdirSync(path.dirname(t.file), { recursive: true });
    fs.writeFileSync(t.file, Buffer.from(b64, 'base64'));
    console.log('ok', path.relative(root, t.file), t.size);
  }
  app.quit();
});
