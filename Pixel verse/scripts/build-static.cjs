const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'pixelverse-static');
const apiUrl = process.env.PUBLIC_API_URL;
if (!apiUrl || !/^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(apiUrl)) {
  throw new Error('PUBLIC_API_URL debe contener la URL pública HTTPS del backend.');
}
fs.mkdirSync(output, { recursive: true });
for (const entry of ['index.html', 'css', 'js', 'assets']) {
  fs.cpSync(path.join(root, entry), path.join(output, entry), { recursive: true });
}
const configPath = path.join(output, 'js', 'config.js');
const config = fs.readFileSync(configPath, 'utf8');
const apiSetting = /API_URL\s*:\s*(['"])[^'"\r\n]*\1/;
if (!apiSetting.test(config)) throw new Error('No se encontró API_URL en js/config.js.');
fs.writeFileSync(configPath, config.replace(apiSetting, 'API_URL: ' + JSON.stringify(apiUrl.replace(/\/$/, ''))));
