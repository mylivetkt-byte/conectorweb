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

// GET /api/auditoria/auxiliares
router.get('/auxiliares', async (req, res) => {
  try {
    const [usrRows, cajaRows] = await Promise.all([
      queryAcrossCajas('SELECT DISTINCT V_USUARIO FROM RELACION_ELIMINADOS WHERE V_USUARIO IS NOT NULL ORDER BY V_USUARIO').catch(() => []),
      queryAcrossCajas('SELECT DISTINCT V_CAJA FROM RELACION_ELIMINADOS WHERE V_CAJA IS NOT NULL ORDER BY V_CAJA').catch(() => [])
    ]);
    const usrSet = new Set((usrRows || []).map(r => (r.V_USUARIO || '').trim()).filter(Boolean));
    const cajasSet = new Set((cajaRows || []).map(r => (r.V_CAJA || '').trim()).filter(Boolean));
    getCajasOdbcForEmpresa().forEach(c => { if (c.nombre) cajasSet.add(c.nombre.trim()); });

    res.json({
      ok: true,
      usuarios: Array.from(usrSet).sort(),
      cajas: Array.from(cajasSet).sort()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auditoria/eliminados
router.get('/eliminados', async (req, res) => {
  try {
    const { search, fechaInicio, fechaFin, usuario, caja } = req.query;
    const where = [];
    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      where.push(`(DESCRIPCION LIKE '%${s}%' OR V_N_FACTURA LIKE '%${s}%' OR V_CLIENTE LIKE '%${s}%')`);
    }
    if (fechaInicio && fechaInicio.trim()) {
      where.push(`VFECHA >= '${sqlStr(fechaInicio.trim())} 00:00:00'`);
    }
    if (fechaFin && fechaFin.trim()) {
      where.push(`VFECHA <= '${sqlStr(fechaFin.trim())} 23:59:59'`);
    }
    if (usuario && usuario.trim()) {
      where.push(`V_USUARIO = '${sqlStr(usuario.trim())}'`);
    }
    if (caja && caja.trim()) {
      where.push(`V_CAJA = '${sqlStr(caja.trim())}'`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryAcrossCajas(`
      SELECT TOP 300 IDTRANSA_ARTICULO, VFECHA, HORA, V_N_FACTURA, DESCRIPCION, VCANTIDAD,
             VVALOR, TOTAL, V_USUARIO, V_CAJA, UBICACION, V_CLIENTE
      FROM RELACION_ELIMINADOS
      ${whereSql}
      ORDER BY VFECHA DESC, IDTRANSA_ARTICULO DESC
    `, [], caja);

    const items = sanitizeRows(rows).map(r => ({
      ...r,
      VCANTIDAD: Number(r.VCANTIDAD || 0),
      VVALOR: Number(r.VVALOR || 0),
      TOTAL: Number(r.TOTAL || 0),
      FECHA_STR: r.VFECHA ? String(r.VFECHA).substring(0, 10) : '',
      HORA_STR: r.HORA ? String(r.HORA).substring(0, 8) : ''
    }));

    res.json({ ok: true, items });
  } catch (err) {
    console.error('[auditoria] ERROR eliminados:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
