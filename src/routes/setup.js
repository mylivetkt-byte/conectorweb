const express = require('express');
const os = require('os');
const { readConfig, saveConfig } = require('../config');
const { testConnection } = require('../db/odbcTest');

const router = express.Router();

function buildConnectionString({ driver, server, port, database, user, password, trusted }) {
  const parts = [
    `DRIVER={${driver}}`,
    `SERVER=${server},${port}`,
    `DATABASE=${database}`,
  ];
  if (trusted === 'YES') {
    parts.push('TRUSTED_CONNECTION=YES');
  } else {
    parts.push(`UID=${user}`);
    parts.push(`PWD=${password}`);
  }
  return parts.join(';');
}

// GET /api/setup/config  -> devuelve config actual + lista de drivers ODBC instalados
router.get('/setup/config', async (req, res, next) => {
  try {
    const config = readConfig();

    // Listar drivers ODBC de Windows vía registro
    const drivers = [];
    try {
      const regPaths = [
        'HKLM\\SOFTWARE\\ODBC\\ODBCINST.INI\\ODBC Drivers',
        'HKLM\\SOFTWARE\\WOW6432Node\\ODBC\\ODBCINST.INI\\ODBC Drivers',
      ];
      for (const p of regPaths) {
        try {
          const out = require('child_process').execSync(
            `reg query "${p}" /s`,
            { windowsHide: true }
          ).toString();
          const matches = out.match(/^\s*([^\r\n]+)\s+REG_SZ\s+/gm) || [];
          matches.forEach((line) => {
            const name = line.trim().replace(/\s+REG_SZ\s+.*$/, '');
            if (name && !drivers.includes(name)) drivers.push(name);
          });
        } catch (_) {}
      }
    } catch (_) {}

    res.json({
      config,
      drivers,
      os: `${os.type()} ${os.release()}`,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/setup/test  -> prueba una cadena ODBC
router.post('/setup/test', async (req, res, next) => {
  try {
    const { odbcConnectionString } = req.body;
    if (!odbcConnectionString) {
      return res.status(400).json({ ok: false, error: 'cadena ODBC requerida' });
    }
    const result = await testConnection(odbcConnectionString);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/setup/build  -> construye la cadena ODBC a partir de campos
router.post('/setup/build', (req, res) => {
  try {
    const conn = buildConnectionString(req.body || {});
    res.json({ odbcConnectionString: conn });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/setup/save  -> guarda config en .env
router.post('/setup/save', (req, res) => {
  try {
    const { odbcConnectionString, jwtSecret, jwtExpires, port, frontendOrigin } = req.body;
    if (!odbcConnectionString) {
      return res.status(400).json({ error: 'cadena ODBC requerida' });
    }
    const saved = saveConfig({
      odbcConnectionString,
      jwtSecret: jwtSecret || undefined,
      jwtExpires: jwtExpires || undefined,
      port: port || undefined,
      frontendOrigin: frontendOrigin || undefined,
    });
    res.json({ ok: true, config: saved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;