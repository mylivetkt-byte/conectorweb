const express = require('express');
const { query, queryAcrossCajas, getCajasOdbcForEmpresa } = require('../db/hfsql');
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

// GET /api/facturas/auxiliares - listas de cajas y usuarios
router.get('/auxiliares', async (req, res) => {
  try {
    const [cajasRows, usrRows] = await Promise.all([
      queryAcrossCajas('SELECT DISTINCT CAJA FROM transaccion WHERE CAJA IS NOT NULL AND CAJA <> \'\' ORDER BY CAJA').catch(() => []),
      queryAcrossCajas('SELECT DISTINCT USUARIO FROM transaccion WHERE USUARIO IS NOT NULL AND USUARIO <> \'\' ORDER BY USUARIO').catch(() => [])
    ]);
    const cajasSet = new Set((cajasRows || []).map(r => (r.CAJA || '').trim()).filter(Boolean));
    const extraCajas = getCajasOdbcForEmpresa();
    extraCajas.forEach(c => { if (c.nombre) cajasSet.add(c.nombre.trim()); });

    const usrSet = new Set((usrRows || []).map(r => (r.USUARIO || '').trim()).filter(Boolean));

    res.json({
      ok: true,
      cajas: Array.from(cajasSet).sort(),
      usuarios: Array.from(usrSet).sort()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/facturas - buscador de facturas
router.get('/', async (req, res) => {
  try {
    const { search, fechaInicio, fechaFin, caja, usuario } = req.query;
    const where = [];
    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      where.push(`(NUMERO LIKE '%${s}%' OR VCLIENTE LIKE '%${s}%' OR NIT LIKE '%${s}%')`);
    }
    if (fechaInicio && fechaInicio.trim()) {
      where.push(`FECHA_T >= '${sqlStr(fechaInicio.trim())} 00:00:00'`);
    }
    if (fechaFin && fechaFin.trim()) {
      where.push(`FECHA_T <= '${sqlStr(fechaFin.trim())} 23:59:59'`);
    }
    if (caja && caja.trim()) {
      where.push(`CAJA = '${sqlStr(caja.trim())}'`);
    }
    if (usuario && usuario.trim()) {
      where.push(`UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usuario.trim())}')`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryAcrossCajas(`
      SELECT TOP 300 ID_COMPRO, NUMERO, TIPO, FECHA_T, HORA, VCLIENTE, NIT, CAJA, USUARIO,
             SUBTOTAL, DESCUENTO, VALORVENTA, FPAGOEFECTIVO, OTRASFPAGO, TOTIVA5, TOTIVA19, CUFE
      FROM transaccion
      ${whereSql}
      ORDER BY FECHA_T DESC, ID_COMPRO DESC
    `, [], caja);

    const items = sanitizeRows(rows).map(r => ({
      ...r,
      VALORVENTA: Number(r.VALORVENTA || 0),
      SUBTOTAL: Number(r.SUBTOTAL || 0),
      DESCUENTO: Number(r.DESCUENTO || 0),
      TOTIVA5: Number(r.TOTIVA5 || 0),
      TOTIVA19: Number(r.TOTIVA19 || 0),
      FECHA_STR: r.FECHA_T ? String(r.FECHA_T).substring(0, 10) : '',
      HORA_STR: r.HORA ? String(r.HORA).substring(0, 8) : ''
    }));
    res.json({ ok: true, items });
  } catch (err) {
    console.error('[facturas] ERROR listar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/facturas/por-usuario - resumen de ventas por usuario/cajero y caja
router.get('/por-usuario', async (req, res) => {
  try {
    const { fechaInicio, fechaFin, caja } = req.query;
    const where = [];
    if (fechaInicio && fechaInicio.trim()) {
      where.push(`FECHA_T >= '${sqlStr(fechaInicio.trim())} 00:00:00'`);
    }
    if (fechaFin && fechaFin.trim()) {
      where.push(`FECHA_T <= '${sqlStr(fechaFin.trim())} 23:59:59'`);
    }
    if (caja && caja.trim()) {
      where.push(`CAJA = '${sqlStr(caja.trim())}'`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await query(`
      SELECT USUARIO, CAJA, COUNT(*) AS CANT_FACTURAS,
             SUM(VALORVENTA) AS TOTAL_VENTA,
             SUM(DESCUENTO) AS TOTAL_DCTO,
             SUM(TOTIVA5 + TOTIVA19) AS TOTAL_IVA
      FROM transaccion
      ${whereSql}
      GROUP BY USUARIO, CAJA
      ORDER BY TOTAL_VENTA DESC
    `);
    const items = sanitizeRows(rows).map(r => ({
      USUARIO: r.USUARIO || 'SIN USUARIO',
      CAJA: r.CAJA || 'SIN CAJA',
      CANT_FACTURAS: Number(r.CANT_FACTURAS || 0),
      TOTAL_VENTA: Number(r.TOTAL_VENTA || 0),
      TOTAL_DCTO: Number(r.TOTAL_DCTO || 0),
      TOTAL_IVA: Number(r.TOTAL_IVA || 0),
      PROMEDIO: Number(r.CANT_FACTURAS || 0) > 0 ? Number(r.TOTAL_VENTA || 0) / Number(r.CANT_FACTURAS) : 0
    }));
    res.json({ ok: true, items });
  } catch (err) {
    console.error('[facturas] ERROR por-usuario:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/facturas/:numero - detalle de artículos de una factura
router.get('/:numero', async (req, res) => {
  try {
    const num = sqlStr(req.params.numero);
    const [cabRows, detRows] = await Promise.all([
      queryAcrossCajas(`SELECT * FROM transaccion WHERE NUMERO = '${num}'`),
      queryAcrossCajas(`SELECT * FROM TRANSA_ARTICULO WHERE V_N_FACTURA = '${num}' ORDER BY IDTRANSA_ARTICULO ASC`)
    ]);
    res.json({
      ok: true,
      cabecera: sanitizeRows(cabRows)[0] || null,
      detalle: sanitizeRows(detRows).map(d => ({
        ...d,
        VCANTIDAD: Number(d.VCANTIDAD || 0),
        VVALOR: Number(d.VVALOR || 0),
        TOTAL: Number(d.TOTAL || 0),
        TOTALIVA: Number(d.TOTALIVA || 0)
      }))
    });
  } catch (err) {
    console.error('[facturas] ERROR detalle:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
