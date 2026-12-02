const express = require('express');
const { query } = require('../db/hfsql');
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

// GET /api/compras-proveedor - resumen por proveedor y notas detalladas
router.get('/', async (req, res) => {
  try {
    const { proveedor, modo, fechaInicio, fechaFin } = req.query;
    const where = [];
    if (modo && modo.trim()) {
      where.push(`MODO = '${sqlStr(modo.trim())}'`);
    } else {
      where.push(`MODO = 'INGRESO'`);
    }
    if (proveedor && proveedor.trim()) {
      where.push(`PROVEEDOR LIKE '%${sqlStr(proveedor.trim())}%'`);
    }
    if (fechaInicio && fechaInicio.trim()) {
      where.push(`FECHA >= '${sqlStr(fechaInicio.trim())} 00:00:00'`);
    }
    if (fechaFin && fechaFin.trim()) {
      where.push(`FECHA <= '${sqlStr(fechaFin.trim())} 23:59:59'`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [resumenRows, notasRows] = await Promise.all([
      query(`
        SELECT PROVEEDOR,
               COUNT(*) AS CANT_NOTAS,
               SUM(BASEEXCLU) AS BASE_EXENTA,
               SUM(BASE_5) AS BASE_5,
               SUM(BASE_19) AS BASE_19,
               SUM(IVA_5) AS IVA_5,
               SUM(IVA_19) AS IVA_19,
               SUM(TOTAL) AS TOTAL_COMPRAS
        FROM NOTADEINVENTARIO
        ${whereSql}
        GROUP BY PROVEEDOR
        ORDER BY TOTAL_COMPRAS DESC
      `),
      query(`
        SELECT TOP 300 IDNOTADEINVENTARIO, NUMERO, FECHA, MODO, PROVEEDOR, CAJA, USUARIO,
               BASEEXCLU, BASE_5, BASE_19, IVA_5, IVA_19, TOTAL
        FROM NOTADEINVENTARIO
        ${whereSql}
        ORDER BY FECHA DESC, IDNOTADEINVENTARIO DESC
      `)
    ]);

    const resumen = sanitizeRows(resumenRows).map(r => ({
      PROVEEDOR: r.PROVEEDOR || 'SIN PROVEEDOR',
      CANT_NOTAS: Number(r.CANT_NOTAS || 0),
      BASE_EXENTA: Number(r.BASE_EXENTA || 0),
      BASE_5: Number(r.BASE_5 || 0),
      BASE_19: Number(r.BASE_19 || 0),
      IVA_5: Number(r.IVA_5 || 0),
      IVA_19: Number(r.IVA_19 || 0),
      TOTAL_COMPRAS: Number(r.TOTAL_COMPRAS || 0)
    }));

    const notas = sanitizeRows(notasRows).map(r => ({
      ...r,
      TOTAL: Number(r.TOTAL || 0),
      BASEEXCLU: Number(r.BASEEXCLU || 0),
      BASE_5: Number(r.BASE_5 || 0),
      BASE_19: Number(r.BASE_19 || 0),
      IVA_5: Number(r.IVA_5 || 0),
      IVA_19: Number(r.IVA_19 || 0),
      FECHA_STR: r.FECHA ? String(r.FECHA).substring(0, 10) : ''
    }));

    res.json({ ok: true, resumen, notas });
  } catch (err) {
    console.error('[compras-proveedor] ERROR:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
