// Self-contained message for the user's local preview. No mail is sent.
function makeSample(html, plain) {
  const crlf = '\r\n';
  const related = '=_MMH_related';
  const alternative = '=_MMH_alternative';
  const images = new Map();
  const markup = html.replace(/(\ssrc\s*=\s*)(["'])data:image\/png;base64,([a-z0-9+/=\s]+)\2/gi,
    (_, prefix, quote, data) => {
      const png = data.replace(/\s/g, '');
      if (!images.has(png)) images.set(png, 'mmh-' + (images.size + 1));
      return prefix + quote + 'cid:' + images.get(png) + '@preview.invalid' + quote;
    });

  // Encode the text parts as UTF-8 even in a bare JS context without Buffer or btoa.
  function encode(text) {
    const bytes = encodeURIComponent(text.replace(/\r\n?|\n/g, crlf))
      .replace(/%([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let result = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const block = (bytes.charCodeAt(i) << 16) | (bytes.charCodeAt(i + 1) << 8) | bytes.charCodeAt(i + 2);
      result += alphabet[block >>> 18] + alphabet[(block >>> 12) & 63]
        + (i + 1 < bytes.length ? alphabet[(block >>> 6) & 63] : '=')
        + (i + 2 < bytes.length ? alphabet[block & 63] : '=');
    }
    return result;
  }

  const lines = [
    'Subject: MMH signature preview',
    'MIME-Version: 1.0',
    'Content-Type: multipart/related; type="multipart/alternative";',
    ' boundary="' + related + '"', '',
    '--' + related,
    'Content-Type: multipart/alternative; boundary="' + alternative + '"', ''
  ];
  function payload(base64) {
    lines.push('Content-Transfer-Encoding: base64', '');
    for (let i = 0; i < base64.length; i += 76) lines.push(base64.slice(i, i + 76));
  }

  lines.push('--' + alternative, 'Content-Type: text/plain; charset=UTF-8');
  payload(encode(plain));
  lines.push('--' + alternative, 'Content-Type: text/html; charset=UTF-8');
  payload(encode('<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body>'
    + markup + '</body></html>'));
  lines.push('--' + alternative + '--');
  for (const [png, id] of images) {
    lines.push('--' + related,
      'Content-Type: image/png; name="' + id + '.png"',
      'Content-ID: <' + id + '@preview.invalid>',
      'Content-Disposition: inline; filename="' + id + '.png"');
    payload(png);
  }
  lines.push('--' + related + '--', '');
  return lines.join(crlf);
}
