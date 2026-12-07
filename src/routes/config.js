const express = require('express');
const fs = require('fs');
const path = require('path');
const { ping, resetConnection } = require('../db/hfsql');

const router = express.Router();
const ENV_PATH = path.resolve(__dirname, '../../.env');

function readEnv() {
  if (!fs.existsSync(ENV_PATH)) return {};
  const text = fs.readFileSync(ENV_PATH, 'utf8');
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

function writeEnv(updates) {
  const env = readEnv();
  Object.assign(env, updates);
  const lines = Object.entries(env).map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(ENV_PATH, lines.join('\n') + '\n', 'utf8');
}

// Clave maestra para acceder a configuración (leída dinámicamente de .env / entorno)
function getAdminPassword() {
  const env = readEnv();
  return String(env.ADMIN_CONFIG_PASSWORD || process.env.ADMIN_CONFIG_PASSWORD || '369700').trim();
}
const EMPRESAS_PATH = path.resolve(__dirname, '../../empresas.json');

function readEmpresas() {
  if (!fs.existsSync(EMPRESAS_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(EMPRESAS_PATH, 'utf8'));
  } catch (_) {
    return [];
  }
}

function writeEmpresas(data) {
  fs.writeFileSync(EMPRESAS_PATH, JSON.stringify(data, null, 2), 'utf8');
}

// GET /api/config/empresas — público para alimentar el selector de login
router.get('/config/empresas', (req, res) => {
  const empresas = readEmpresas();
  res.json({
    ok: true,
    empresas: empresas.filter(e => e.activo !== false).map(e => ({
      id: e.id,
      nombre: e.nombre,
      database: e.database || '',
      odbc: e.odbc || '',
      url: e.url || '',
      cajasOdbc: e.cajasOdbc || []
    }))
  });
});

// POST /api/config/verificar-clave — valida la clave maestra
router.post('/config/verificar-clave', (req, res) => {
  const { password } = req.body || {};
  const ingresada = String(password ?? '').trim();
  if (ingresada && ingresada === getAdminPassword()) {
    return res.json({ ok: true, autorizado: true });
  }
  return res.status(403).json({ ok: false, error: 'Contraseña de administrador incorrecta' });
});

// GET /api/config/status — prueba la conexión ODBC ahora mismo
router.get('/config/status', async (req, res) => {
  try {
    await ping();
    res.json({ ok: true, connected: true });
  } catch (err) {
    res.json({ ok: false, connected: false, error: err.message });
  }
});

// GET /api/config/cola-pendientes — estado de la cola de actualizaciones pendientes
router.get('/config/cola-pendientes', (req, res) => {
  try {
    const { getQueueSummary } = require('../db/cajasQueue');
    res.json({ ok: true, ...getQueueSummary() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /api/config/procesar-cola — fuerza procesar la cola de pendientes ahora mismo
router.post('/config/procesar-cola', async (req, res) => {
  try {
    const { processQueue, getQueueSummary } = require('../db/cajasQueue');
    await processQueue();
    res.json({ ok: true, message: 'Cola procesada', ...getQueueSummary() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /api/config/probar-cajas — prueba la conexión ODBC de una lista de cajas
router.post('/config/probar-cajas', async (req, res) => {
  const { cajas } = req.body || {};
  if (!Array.isArray(cajas) || cajas.length === 0) {
    return res.status(400).json({ ok: false, error: 'No se enviaron cajas para probar' });
  }

  let odbc;
  try {
    odbc = require('odbc');
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Módulo ODBC no disponible' });
  }

  const resultados = [];

  for (const c of cajas) {
    const nombre = String(c.nombre || 'Caja').trim();
    const connStr = String(c.odbc || '').trim();

    if (!connStr) {
      resultados.push({ nombre, ok: false, error: 'Cadena ODBC vacía' });
      continue;
    }

    try {
      const conn = await new Promise((resolve, reject) => {
        let done = false;
        const timer = setTimeout(() => {
          if (!done) {
            done = true;
            reject(new Error('Tiempo de espera agotado (timeout 6s)'));
          }
        }, 6000);

        odbc.connect(connStr, (err, connection) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (err) return reject(err);
          resolve(connection);
        });
      });

      try { await conn.close(); } catch (_) {}
      resultados.push({ nombre, ok: true, mensaje: 'Conexión a HFSQL exitosa' });
    } catch (err) {
      resultados.push({ nombre, ok: false, error: err.message || 'Error al conectar' });
    }
  }

  res.json({ ok: true, resultados });
});

// POST /api/config/empresas — guardar lista completa de empresas (requiere clave maestra)
router.post('/config/empresas', (req, res) => {
  const { password, empresas } = req.body || {};
  const ingresada = String(password ?? '').trim();
  if (!ingresada || ingresada !== getAdminPassword()) {
    return res.status(403).json({ ok: false, error: 'Contraseña de administrador incorrecta' });
  }
  if (!Array.isArray(empresas)) {
    return res.status(400).json({ ok: false, error: 'El formato de empresas es inválido' });
  }
  writeEmpresas(empresas);
  res.json({ ok: true, message: 'Empresas actualizadas con éxito', empresas });
});

// GET /api/config — devuelve la configuración actual (soporta ?empresaId=xxx)
router.get('/config', (req, res) => {
  const env = readEnv();
  const empresaId = req.query.empresaId || req.headers['x-empresa-id'] || '';
  let odbcStr = env.ODBC_CONNECTION_STRING || '';

  if (empresaId) {
    const { resolveConnectionString } = require('../db/hfsql');
    odbcStr = resolveConnectionString(empresaId);
  }

  res.json({
    empresaId,
    ODBC_CONNECTION_STRING: odbcStr,
    JWT_EXPIRES: env.JWT_EXPIRES || '8h',
    PORT: env.PORT || '3000',
    FRONT_ORIGIN: env.FRONT_ORIGIN || '*',
  });
});

// POST /api/config — guarda la configuración de una empresa o la global
router.post('/config', async (req, res) => {
  try {
    const { empresaId, ODBC_CONNECTION_STRING, JWT_EXPIRES, PORT, FRONT_ORIGIN } = req.body || {};
    
    // Si se especificó una empresa, guardar la cadena ODBC directamente en empresas.json
    if (empresaId && empresaId !== 'default') {
      const empresas = readEmpresas();
      const idx = empresas.findIndex(e => e.id === empresaId);
      if (idx !== -1) {
        if (ODBC_CONNECTION_STRING !== undefined) {
          empresas[idx].odbc = ODBC_CONNECTION_STRING.trim();
          // Extraer el Database= de la cadena si viene
          const matchDb = ODBC_CONNECTION_STRING.match(/Database=([^;]+)/i);
          if (matchDb) empresas[idx].database = matchDb[1].trim();
        }
        writeEmpresas(empresas);
        resetConnection(empresaId);
        await ping(empresaId);
        return res.json({ ok: true, connected: true, empresaId, message: `Conexión de ${empresas[idx].nombre} guardada y probada con éxito.` });
      }
    }

    // Configuración global (.env)
    const updates = {};
    if (ODBC_CONNECTION_STRING !== undefined) updates.ODBC_CONNECTION_STRING = ODBC_CONNECTION_STRING;
    if (JWT_EXPIRES !== undefined) updates.JWT_EXPIRES = JWT_EXPIRES;
    if (PORT !== undefined) updates.PORT = PORT;
    if (FRONT_ORIGIN !== undefined) updates.FRONT_ORIGIN = FRONT_ORIGIN;

    writeEnv(updates);

    if (updates.ODBC_CONNECTION_STRING) process.env.ODBC_CONNECTION_STRING = updates.ODBC_CONNECTION_STRING;
    if (updates.JWT_EXPIRES) process.env.JWT_EXPIRES = updates.JWT_EXPIRES;
    if (updates.PORT) process.env.PORT = updates.PORT;
    if (updates.FRONT_ORIGIN) process.env.FRONT_ORIGIN = updates.FRONT_ORIGIN;

    resetConnection();
    await ping();

    res.json({ ok: true, connected: true, message: 'Configuración global actualizada y reconectada.' });
  } catch (err) {
    res.status(500).json({ ok: false, connected: false, error: err.message });
  }
});

module.exports = router;
