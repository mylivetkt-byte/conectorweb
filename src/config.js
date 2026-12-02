const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', '.env');

function ensureConfigFile() {
  if (!fs.existsSync(CONFIG_PATH)) {
    fs.writeFileSync(CONFIG_PATH, '', 'utf8');
  }
}

function parseEnv(content) {
  const result = {};
  content.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const idx = trimmed.indexOf('=');
    if (idx === -1) return;
    result[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  });
  return result;
}

function readConfig() {
  ensureConfigFile();
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const parsed = parseEnv(raw);
  return {
    port: parsed.PORT || '3000',
    odbcConnectionString:
      parsed.ODBC_CONNECTION_STRING ||
      'DRIVER={WinDev HFSQL};SERVER=192.168.0.144,4900;DATABASE=;TRUSTED_CONNECTION=YES',
    jwtSecret: parsed.JWT_SECRET || '',
    jwtExpires: parsed.JWT_EXPIRES || '8h',
    frontendOrigin: parsed.FRONT_ORIGIN || '*',
  };
}

function saveConfig(data) {
  const existing = readConfig();
  const merged = { ...existing, ...data };
  const content = [
    '# Servidor',
    `PORT=${merged.port}`,
    '',
    '# Cadena ODBC al servidor HFSQL C/S',
    `ODBC_CONNECTION_STRING=${merged.odbcConnectionString}`,
    '',
    '# Seguridad',
    `JWT_SECRET=${merged.jwtSecret}`,
    `JWT_EXPIRES=${merged.jwtExpires}`,
    '',
    '# CORS',
    `FRONT_ORIGIN=${merged.frontendOrigin}`,
    '',
  ].join('\n');
  fs.writeFileSync(CONFIG_PATH, content, 'utf8');
  return merged;
}

module.exports = { readConfig, saveConfig, CONFIG_PATH };