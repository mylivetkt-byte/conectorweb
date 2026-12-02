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

// GET /api/ventas-ubicacion/ubicaciones - lista de ubicaciones de la tabla ubica
router.get('/ubicaciones', async (req, res) => {
  try {
    const rows = await query('SELECT NOMBRE FROM ubica ORDER BY NOMBRE');
    const ubicaciones = Array.from(new Set(
      (rows || []).map(r => (r.NOMBRE || '').trim()).filter(Boolean)
    ));
    res.json({ ok: true, ubicaciones });
  } catch (err) {
    console.error('[ventas-ubicacion] ERROR ubicaciones:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/ventas-ubicacion/consulta - consultar ventas por ubicación y rango de fechas
router.get('/consulta', async (req, res) => {
  try {
    const { ubicacion, fechaInicio, fechaFin } = req.query;

    const whereClauses = [];

    if (ubicacion && ubicacion.trim()) {
      const ub = sqlStr(ubicacion.trim());
      whereClauses.push(`(UBICACION = '${ub}' OR UBICACION = '${ub.toUpperCase()}')`);
    }

    if (fechaInicio && fechaInicio.trim()) {
      const fi = sqlStr(fechaInicio.trim());
      whereClauses.push(`VFECHA >= '${fi} 00:00:00'`);
    }

    if (fechaFin && fechaFin.trim()) {
      const ff = sqlStr(fechaFin.trim());
      whereClauses.push(`VFECHA <= '${ff} 23:59:59'`);
    }

    const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // 1. Resumen consolidado: Total valor venta y Total cantidad de productos
    const sqlResumen = `
      SELECT 
        SUM(TOTAL) as TOTAL_VENTAS, 
        SUM(VCANTIDAD) as TOTAL_CANTIDAD, 
        COUNT(*) as TOTAL_REGISTROS 
      FROM TRANSA_ARTICULO 
      ${whereStr}
    `;

    // 2. Agrupado por producto/artículo para ver qué productos se vendieron
    const sqlArticulos = `
      SELECT 
        DESCRIPCION, 
        SUM(VCANTIDAD) as CANTIDAD, 
        SUM(TOTAL) as TOTAL 
      FROM TRANSA_ARTICULO 
      ${whereStr}
      GROUP BY DESCRIPCION 
      ORDER BY SUM(TOTAL) DESC
    `;

    // 3. Detalle de transacciones individuales
    const sqlDetalle = `
      SELECT TOP 200 
        IDTRANSA_ARTICULO, 
        VFECHA, 
        V_N_FACTURA, 
        DESCRIPCION, 
        VCANTIDAD, 
        VVALOR, 
        TOTAL, 
        V_CLIENTE, 
        V_CAJA, 
        UBICACION, 
        HORA 
      FROM TRANSA_ARTICULO 
      ${whereStr}
      ORDER BY VFECHA DESC, IDTRANSA_ARTICULO DESC
    `;

    const [resumenRows, articulosRows, detalleRows] = await Promise.all([
      query(sqlResumen),
      query(sqlArticulos).catch(() => []),
      query(sqlDetalle).catch(() => [])
    ]);

    const resumen = (resumenRows && resumenRows[0]) ? {
      totalVentas: Number(resumenRows[0].TOTAL_VENTAS || 0),
      totalCantidad: Number(resumenRows[0].TOTAL_CANTIDAD || 0),
      totalRegistros: Number(resumenRows[0].TOTAL_REGISTROS || 0)
    } : { totalVentas: 0, totalCantidad: 0, totalRegistros: 0 };

    const porArticulo = sanitizeRows(articulosRows);
    const detalle = sanitizeRows(detalleRows);

    res.json({
      ok: true,
      ubicacion: ubicacion || 'TODAS',
      fechaInicio: fechaInicio || null,
      fechaFin: fechaFin || null,
      resumen,
      porArticulo,
      detalle
    });
  } catch (err) {
    console.error('[ventas-ubicacion] ERROR consulta:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
