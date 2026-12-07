const express = require('express');
const {
  query,
  queryWithOdbc,
  getCajasOdbcForEmpresa,
  getCurrentEmpresaId
} = require('../db/hfsql');
const { addPendingOperation } = require('../db/cajasQueue');

const router = express.Router();

function sqlStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/'/g, "''");
}

function normalizeNombre(raw) {
  return String(raw || '').trim().toUpperCase().slice(0, 30);
}

// Replica una operación SQL en todas las cajas configuradas (o encola si alguna está apagada)
async function replicateAcrossCajas({ checkSql, writeSql, descripcion, skipIfCheckRows = true }) {
  const cajas = getCajasOdbcForEmpresa();
  if (!cajas || cajas.length === 0) {
    return { totalCajas: 0, sincronizadas: 0, enCola: 0, yaExistian: 0, detalle: [] };
  }

  const empresaId = getCurrentEmpresaId();
  let sincronizadas = 0;
  let enCola = 0;
  let yaExistian = 0;

  const detalle = await Promise.all(
    cajas.map(async (c) => {
      try {
        if (checkSql && skipIfCheckRows) {
          const existing = await queryWithOdbc(c.odbc, checkSql);
          if (existing && existing.length > 0) {
            yaExistian++;
            return { caja: c.nombre, status: 'exists' };
          }
        }
        await queryWithOdbc(c.odbc, writeSql);
        sincronizadas++;
        return { caja: c.nombre, status: 'synced' };
      } catch (err) {
        enCola++;
        console.warn(`[ubicaciones] Caja '${c.nombre}' no respondió (${err.message}). Encolando operación...`);
        addPendingOperation({
          empresaId,
          cajaNombre: c.nombre,
          cajaOdbc: c.odbc,
          sql: writeSql,
          params: [],
          descripcion
        });
        return { caja: c.nombre, status: 'queued', error: err.message };
      }
    })
  );

  return {
    totalCajas: cajas.length,
    sincronizadas,
    enCola,
    yaExistian,
    detalle
  };
}

// GET /api/ubicaciones - listar ubicaciones de la tabla ubica
router.get('/', async (req, res) => {
  try {
    const rows = await query('SELECT CODIGOU, NOMBRE FROM ubica ORDER BY NOMBRE');
    const items = (rows || []).map((r) => ({
      CODIGOU: r.CODIGOU !== undefined && r.CODIGOU !== null ? r.CODIGOU.toString() : '',
      NOMBRE: String(r.NOMBRE || '').trim()
    }));
    const cajas = getCajasOdbcForEmpresa();
    res.json({
      ok: true,
      items,
      cajasConfiguradas: cajas.map((c) => c.nombre)
    });
  } catch (err) {
    console.error('[ubicaciones] ERROR listar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/ubicaciones - crear ubicación en BD principal y replicar en las cajas configuradas
router.post('/', async (req, res) => {
  try {
    const nombre = normalizeNombre(req.body && req.body.nombre);
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre de la ubicación es requerido' });
    }

    const nombreSql = sqlStr(nombre);
    const dup = await query(
      `SELECT CODIGOU, NOMBRE FROM ubica WHERE UPPER(TRIM(NOMBRE)) = '${nombreSql}'`
    );
    if (dup && dup.length > 0) {
      return res.status(409).json({
        error: `Ya existe la ubicación "${String(dup[0].NOMBRE || nombre).trim()}"`
      });
    }

    const insertSql = `INSERT INTO ubica (NOMBRE) VALUES ('${nombreSql}')`;
    await query(insertSql);

    const createdRows = await query(
      `SELECT TOP 1 CODIGOU, NOMBRE FROM ubica WHERE UPPER(TRIM(NOMBRE)) = '${nombreSql}' ORDER BY CODIGOU DESC`
    ).catch(() => []);
    const created = createdRows && createdRows[0]
      ? {
          CODIGOU: createdRows[0].CODIGOU !== undefined && createdRows[0].CODIGOU !== null
            ? createdRows[0].CODIGOU.toString()
            : '',
          NOMBRE: String(createdRows[0].NOMBRE || nombre).trim()
        }
      : { CODIGOU: '', NOMBRE: nombre };

    const multicaja = await replicateAcrossCajas({
      checkSql: `SELECT CODIGOU FROM ubica WHERE UPPER(TRIM(NOMBRE)) = '${nombreSql}'`,
      writeSql: insertSql,
      descripcion: `Crear ubicación ${nombre}`,
      skipIfCheckRows: true
    });

    let msg = `Ubicación "${nombre}" creada correctamente`;
    if (multicaja.totalCajas > 0) {
      const partes = [];
      if (multicaja.sincronizadas > 0) partes.push(`${multicaja.sincronizadas} caja(s) sincronizada(s)`);
      if (multicaja.yaExistian > 0) partes.push(`${multicaja.yaExistian} ya la tenían`);
      if (multicaja.enCola > 0) partes.push(`${multicaja.enCola} en cola pendiente`);
      msg += ` (${partes.join(', ')})`;
    }

    res.json({ ok: true, message: msg, ubicacion: created, multicaja });
  } catch (err) {
    console.error('[ubicaciones] ERROR crear:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/ubicaciones/:id - renombrar ubicación en BD principal y en las cajas configuradas
router.put('/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const nuevoNombre = normalizeNombre(req.body && req.body.nombre);
    if (!id) return res.status(400).json({ error: 'ID de ubicación inválido' });
    if (!nuevoNombre) return res.status(400).json({ error: 'El nuevo nombre es requerido' });

    const prevRows = await query(`SELECT CODIGOU, NOMBRE FROM ubica WHERE CODIGOU = ${sqlStr(id)}`);
    if (!prevRows || prevRows.length === 0) {
      return res.status(404).json({ error: 'Ubicación no encontrada' });
    }
    const nombreAnterior = normalizeNombre(prevRows[0].NOMBRE);
    const nuevoSql = sqlStr(nuevoNombre);
    const antSql = sqlStr(nombreAnterior);

    const dup = await query(
      `SELECT CODIGOU, NOMBRE FROM ubica WHERE UPPER(TRIM(NOMBRE)) = '${nuevoSql}' AND CODIGOU <> ${sqlStr(id)}`
    );
    if (dup && dup.length > 0) {
      return res.status(409).json({ error: `Ya existe otra ubicación llamada "${nuevoNombre}"` });
    }

    await query(`UPDATE ubica SET NOMBRE = '${nuevoSql}' WHERE CODIGOU = ${sqlStr(id)}`);

    const multicaja = await replicateAcrossCajas({
      writeSql: `UPDATE ubica SET NOMBRE = '${nuevoSql}' WHERE UPPER(TRIM(NOMBRE)) = '${antSql}'`,
      descripcion: `Renombrar ubicación ${nombreAnterior} -> ${nuevoNombre}`,
      skipIfCheckRows: false
    });

    res.json({
      ok: true,
      message: `Ubicación actualizada a "${nuevoNombre}"`,
      ubicacion: { CODIGOU: id, NOMBRE: nuevoNombre },
      multicaja
    });
  } catch (err) {
    console.error('[ubicaciones] ERROR actualizar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/ubicaciones/:id - eliminar ubicación en BD principal y en las cajas configuradas
router.delete('/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'ID de ubicación inválido' });

    const prevRows = await query(`SELECT CODIGOU, NOMBRE FROM ubica WHERE CODIGOU = ${sqlStr(id)}`);
    if (!prevRows || prevRows.length === 0) {
      return res.status(404).json({ error: 'Ubicación no encontrada' });
    }
    const nombre = normalizeNombre(prevRows[0].NOMBRE);
    const nomSql = sqlStr(nombre);

    await query(`DELETE FROM ubica WHERE CODIGOU = ${sqlStr(id)}`);

    const multicaja = await replicateAcrossCajas({
      writeSql: `DELETE FROM ubica WHERE UPPER(TRIM(NOMBRE)) = '${nomSql}'`,
      descripcion: `Eliminar ubicación ${nombre}`,
      skipIfCheckRows: false
    });

    res.json({
      ok: true,
      message: `Ubicación "${nombre}" eliminada`,
      multicaja
    });
  } catch (err) {
    console.error('[ubicaciones] ERROR eliminar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
