const express = require('express');
const { query } = require('../db/hfsql');

const router = express.Router();

// Escapa comillas simples para evitar SQL injection con interpolación
function sqlStr(v) {
  return String(v).replace(/'/g, "''");
}

// Helper para validar número entero positivo
function toInt(v, def) {
  const n = parseInt(v, 10);
  return isNaN(n) || n < 0 ? def : n;
}

// GET /api/tabla?nombre=Usuarios&limit=100&offset=0
router.get('/tabla', async (req, res, next) => {
  try {
    const { nombre, limit = 100, offset = 0 } = req.query;
    if (!nombre) return res.status(400).json({ error: 'parámetro "nombre" requerido' });

    // Validación simple del nombre de tabla (solo alfanumérico y guion bajo)
    if (!/^[A-Za-z0-9_]+$/.test(nombre)) {
      return res.status(400).json({ error: 'nombre de tabla inválido' });
    }

    const limitN = toInt(limit, 100);
    const offsetN = toInt(offset, 0);

    const sql = `SELECT * FROM ${nombre} LIMIT ${limitN} OFFSET ${offsetN}`;
    const rows = await query(sql);
    res.json({ tabla: nombre, total: rows.length, rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/tabla?nombre=Usuarios
// body: { registro: {...} }
router.post('/tabla', async (req, res, next) => {
  try {
    const { nombre } = req.query;
    const { registro } = req.body;
    if (!nombre) return res.status(400).json({ error: 'parámetro "nombre" requerido' });
    if (!registro || typeof registro !== 'object') return res.status(400).json({ error: 'registro requerido' });

    if (!/^[A-Za-z0-9_]+$/.test(nombre)) {
      return res.status(400).json({ error: 'nombre de tabla inválido' });
    }

    const columns = Object.keys(registro).filter(k => /^[A-Za-z0-9_]+$/.test(k));
    const values = columns.map(c => registro[c]);
    const placeholders = columns.map(() => `'${sqlStr(values[c])}'`).join(', ');
    const sql = `INSERT INTO ${nombre} (${columns.join(', ')}) VALUES (${placeholders})`;

    const result = await query(sql);
    res.status(201).json({ ok: true, affectedRows: result.affectedRows || 1 });
  } catch (err) {
    next(err);
  }
});

// PUT /api/tabla?nombre=Usuarios&id=123
// body: { registro: {...} } — asume clave primaria "id"
router.put('/tabla', async (req, res, next) => {
  try {
    const { nombre, id } = req.query;
    const { registro } = req.body;
    if (!nombre || !id) return res.status(400).json({ error: 'parámetros "nombre" e "id" requeridos' });
    if (!registro || typeof registro !== 'object') return res.status(400).json({ error: 'registro requerido' });

    if (!/^[A-Za-z0-9_]+$/.test(nombre)) {
      return res.status(400).json({ error: 'nombre de tabla inválido' });
    }

    const columns = Object.keys(registro).filter(k => /^[A-Za-z0-9_]+$/.test(k));
    const values = columns.map(c => registro[c]);
    const setClause = columns.map((c, i) => `${c} = '${sqlStr(values[i])}'`).join(', ');

    const sql = `UPDATE ${nombre} SET ${setClause} WHERE id = ${parseInt(id)}`;
    const result = await query(sql);
    res.json({ ok: true, affectedRows: result.affectedRows || 0 });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/tabla?nombre=Usuarios&id=123
router.delete('/tabla', async (req, res, next) => {
  try {
    const { nombre, id } = req.query;
    if (!nombre || !id) return res.status(400).json({ error: 'parámetros "nombre" e "id" requeridos' });

    if (!/^[A-Za-z0-9_]+$/.test(nombre)) {
      return res.status(400).json({ error: 'nombre de tabla inválido' });
    }

    const sql = `DELETE FROM ${nombre} WHERE id = ${parseInt(id)}`;
    const result = await query(sql);
    res.json({ ok: true, affectedRows: result.affectedRows || 0 });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
