'use strict';

const $ = id => document.getElementById(id);
const QUIET = 4; // blank modules around the code, required by the QR spec
let current = null; // { url, qr } for the code on screen

// Accepts "example.com" as well as full URLs. Returns null if it isn't a web address.
function parseUrl(text) {
  text = text.trim();
  if (!text || /\s/.test(text)) return null;
  if (!/^https?:\/\//i.test(text)) {
    // Another scheme (mailto:, javascript:), but not a host with a port
    if (/^[a-z][a-z\d+.-]*:(?!\d)/i.test(text)) return null;
    text = 'https://' + text;
  }
  try {
    const url = new URL(text);
    const host = url.hostname;
    return host === 'localhost' || host.startsWith('[') || /[^.]\.[^.]/.test(host) ? url.href : null;
  } catch {
    return null;
  }
}

function makeQr(url, level) {
  const qr = qrcode(0, level); // 0 = smallest version that fits
  qr.addData(url);
  qr.make();
  return qr;
}

function draw(canvas, qr, size, fg, bg) {
  const n = qr.getModuleCount();
  const cell = Math.floor(size / (n + QUIET * 2)); // whole pixels keep edges sharp
  const offset = Math.floor((size - cell * n) / 2);
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = fg;
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.isDark(r, c)) ctx.fillRect(offset + c * cell, offset + r * cell, cell, cell);
}

function toSvg(qr, fg, bg) {
  const n = qr.getModuleCount(), full = n + QUIET * 2;
  let path = '';
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.isDark(r, c)) path += `M${c + QUIET} ${r + QUIET}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges">` +
    `<rect width="${full}" height="${full}" fill="${bg}"/><path fill="${fg}" d="${path}"/></svg>`;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Scanners expect a dark code on a clearly lighter background.
function colorWarning(fg, bg) {
  const f = luminance(fg), b = luminance(bg);
  if (f > b) return 'Many scanners need the code darker than the background.';
  return (b + 0.05) / (f + 0.05) < 4 ? 'These colors are too similar to scan reliably.' : '';
}

function update() {
  const text = $('url').value;
  const url = parseUrl(text);
  let message = '';
  current = null;
  if (url) {
    try {
      current = { url, qr: makeQr(url, $('level').value) };
      message = colorWarning($('fg').value, $('bg').value);
    } catch {
      message = 'This URL is too long. Try a shorter one or a lower damage tolerance.';
    }
  } else if (text.trim()) {
    message = "That doesn't look like a web address.";
  }

  if (current) draw($('qr'), current.qr, Number($('size').value), $('fg').value, $('bg').value);
  $('msg').textContent = message;
  $('url').setAttribute('aria-invalid', String(!current && !!text.trim()));
  $('empty').hidden = !!current;
  $('target').textContent = $('target').title = current ? current.url : '';
  $('qr').setAttribute('aria-label', current ? `QR code for ${current.url}` : 'No QR code');
  for (const id of ['png', 'svg', 'copy']) $(id).disabled = !current;
}

function download(blob, ext) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `qr-${new URL(current.url).hostname.replace(/[^a-z\d.-]/gi, '')}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const pngBlob = () => new Promise(resolve => $('qr').toBlob(resolve, 'image/png'));

$('form').addEventListener('input', update);
$('form').addEventListener('submit', e => e.preventDefault());
$('png').addEventListener('click', async () => download(await pngBlob(), 'png'));
$('svg').addEventListener('click', () =>
  download(new Blob([toSvg(current.qr, $('fg').value, $('bg').value)], { type: 'image/svg+xml' }), 'svg'));

let copyTimer;
$('copy').addEventListener('click', async () => {
  let label = 'Copied';
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob() })]);
  } catch {
    label = "Couldn't copy";
  }
  $('copy').textContent = label;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { $('copy').textContent = 'Copy image'; }, 1800);
});

update();
