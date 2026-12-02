const express = require('express');
const { query } = require('../db/hfsql');
const router = express.Router();

function sqlStr(v) {
  return String(v).replace(/'/g, "''");
}

// GET /api/articulos - list all articulos
router.get('/', async (req, res) => {
  try {
    const rows = await query('SELECT * FROM ARTICULOS ORDER BY NOMBRE');
    const safe = rows.map(r => {
      const o = {};
      for (const k of Object.keys(r)) {
        o[k] = typeof r[k] === 'bigint' ? r[k].toString() : r[k];
      }
      return o;
    });
    res.json({ ok: true, articulos: safe });
  } catch (err) {
    console.error('[articulos] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
})

module.exports = router;