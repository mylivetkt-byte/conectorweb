const express = require('express');
const { query, queryAcrossCajas } = require('../db/hfsql');
const router = express.Router();

function sqlStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/'/g, "''");
}

function sanitizeRows(rows) {
  return (rows || []).map(r => {
    const o = {};
    for (const k of Object.keys(r)) {
      o[k] = typeof r[k] === 'bigint' ? r[k].toString() : (r[k] !== null && typeof r[k] === 'string' ? r[k].trim() : r[k]);
    }
    return o;
  });
}

// GET /api/cartera/creditos
router.get('/creditos', async (req, res) => {
  try {
    const { search, fechaInicio, fechaFin, soloSaldo, estado } = req.query;
    const where = [];
    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      where.push(`(NUMERO LIKE '%${s}%' OR VCLIENTE LIKE '%${s}%' OR NIT LIKE '%${s}%' OR USUARIO LIKE '%${s}%')`);
    }
    if (fechaInicio && fechaInicio.trim()) {
      where.push(`FECHA_T >= '${sqlStr(fechaInicio.trim())} 00:00:00'`);
    }
    if (fechaFin && fechaFin.trim()) {
      where.push(`FECHA_T <= '${sqlStr(fechaFin.trim())} 23:59:59'`);
    }
    if (estado !== undefined && estado !== '' && estado !== 'todos') {
      where.push(`ESTADO = ${parseInt(estado, 10) || 0}`);
    }
    if (soloSaldo === '1' || soloSaldo === 'true') {
      where.push(`(SALDO > 0 OR ESTADO = 0)`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryAcrossCajas(`
      SELECT TOP 400 NUMERO, VCLIENTE, NIT, FECHA_T, CAJA, USUARIO, VALORVENTA, ABONO, SALDO, ESTADO, OTRASFPAGO
      FROM CREDITO
      ${whereSql}
      ORDER BY FECHA_T DESC, ID_COMPRO DESC
    `);
    const items = sanitizeRows(rows).map(r => ({
      ...r,
      ESTADO: Number(r.ESTADO || 0),
      VALORVENTA: Number(r.VALORVENTA || 0),
      ABONO: Number(r.ABONO || 0),
      SALDO: Number(r.SALDO || 0),
      FECHA_STR: r.FECHA_T ? String(r.FECHA_T).substring(0, 10) : ''
    }));
    res.json({ ok: true, items });
  } catch (err) {
    console.error('[cartera] ERROR creditos:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cartera/abonos
router.get('/abonos', async (req, res) => {
  try {
    const { search, fechaInicio, fechaFin } = req.query;
    const where = [];
    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      where.push(`(CLIENTE LIKE '%${s}%' OR NUMERO_ABONO LIKE '%${s}%' OR NUMERO LIKE '%${s}%' OR USUARIO LIKE '%${s}%')`);
    }
    if (fechaInicio && fechaInicio.trim()) {
      where.push(`FECHA >= '${sqlStr(fechaInicio.trim())} 00:00:00'`);
    }
    if (fechaFin && fechaFin.trim()) {
      where.push(`FECHA <= '${sqlStr(fechaFin.trim())} 23:59:59'`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryAcrossCajas(`
      SELECT TOP 300 IDABO_CLI, NUMERO, NUMERO_ABONO, CLIENTE, VALOR, SALDO, FECHA, CAJA, USUARIO, FDEPAGO
      FROM ABO_CLI
      ${whereSql}
      ORDER BY FECHA DESC, IDABO_CLI DESC
    `);
    const items = sanitizeRows(rows).map(r => ({
      ...r,
      VALOR: Number(r.VALOR || 0),
      SALDO: Number(r.SALDO || 0),
      FECHA_STR: r.FECHA ? String(r.FECHA).substring(0, 10) : ''
    }));
    res.json({ ok: true, items });
  } catch (err) {
    console.error('[cartera] ERROR abonos:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cartera/clientes
router.get('/clientes', async (req, res) => {
  try {
    const { search, soloSaldo } = req.query;
    const where = [];
    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      where.push(`(NOMBRE LIKE '%${s}%' OR NIT_CEDULA LIKE '%${s}%' OR TELEFONO LIKE '%${s}%')`);
    }
    if (soloSaldo === '1' || soloSaldo === 'true' || soloSaldo === undefined) {
      where.push(`SALDO > 0`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await query(`
      SELECT TOP 400 IDclientes, NOMBRE, NIT_CEDULA, TELEFONO, DIRECCION, CIUDAD, CUPO, SALDO, CREDITO
      FROM clientes
      ${whereSql}
      ORDER BY SALDO DESC, NOMBRE ASC
    `);
    const items = sanitizeRows(rows).map(r => ({
      ...r,
      CUPO: Number(r.CUPO || 0),
      SALDO: Number(r.SALDO || 0)
    }));
    res.json({ ok: true, items });
  } catch (err) {
    console.error('[cartera] ERROR clientes:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cartera/estado-cuenta - Estado de cuenta completo de un cliente
router.get('/estado-cuenta', async (req, res) => {
  try {
    const cliente = (req.query.cliente || '').trim();
    const nit = (req.query.nit || '').trim();
    if (!cliente && !nit) {
      return res.status(400).json({ error: 'Parámetro cliente o nit requerido' });
    }

    const sCli = sqlStr(cliente);
    const sNit = sqlStr(nit);

    const [cliRows, facturasRows, abonosRows] = await Promise.all([
      query(`
        SELECT TOP 1 IDclientes, NOMBRE, NIT_CEDULA, TELEFONO, DIRECCION, CIUDAD, CUPO, SALDO
        FROM clientes
        WHERE NOMBRE = '${sCli}' OR NIT_CEDULA = '${sNit}'
      `).catch(() => []),
      query(`
        SELECT TOP 500 NUMERO, VCLIENTE, NIT, FECHA_T, CAJA, USUARIO, VALORVENTA, ABONO, SALDO, ESTADO, OTRASFPAGO
        FROM CREDITO
        WHERE VCLIENTE = '${sCli}' OR (NIT <> '' AND NIT = '${sNit}')
        ORDER BY FECHA_T DESC, ID_COMPRO DESC
      `).catch(() => []),
      query(`
        SELECT TOP 200 IDABO_CLI, NUMERO, NUMERO_ABONO, CLIENTE, VALOR, SALDO, FECHA, CAJA, USUARIO, FDEPAGO
        FROM ABO_CLI
        WHERE CLIENTE = '${sCli}' OR CLIENTE LIKE '%${sCli}%'
        ORDER BY FECHA DESC, IDABO_CLI DESC
      `).catch(() => [])
    ]);

    const clienteData = sanitizeRows(cliRows)[0] || {
      NOMBRE: cliente,
      NIT_CEDULA: nit,
      TELEFONO: '',
      DIRECCION: '',
      CIUDAD: '',
      SALDO: 0,
      CUPO: 0
    };

    const facturas = sanitizeRows(facturasRows).map(r => ({
      ...r,
      ESTADO: Number(r.ESTADO || 0),
      VALORVENTA: Number(r.VALORVENTA || 0),
      ABONO: Number(r.ABONO || 0),
      SALDO: Number(r.SALDO || 0),
      FECHA_STR: r.FECHA_T ? String(r.FECHA_T).substring(0, 10) : ''
    }));

    const abonos = sanitizeRows(abonosRows).map(r => ({
      ...r,
      VALOR: Number(r.VALOR || 0),
      SALDO: Number(r.SALDO || 0),
      FECHA_STR: r.FECHA ? String(r.FECHA).substring(0, 10) : ''
    }));

    res.json({
      ok: true,
      cliente: {
        ...clienteData,
        SALDO: Number(clienteData.SALDO || 0),
        CUPO: Number(clienteData.CUPO || 0)
      },
      facturas,
      abonos
    });
  } catch (err) {
    console.error('[cartera] ERROR estado-cuenta:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
