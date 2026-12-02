const express = require('express');
const jwt = require('jsonwebtoken');
const { query } = require('../db/hfsql');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

// POST /api/login
router.post('/login', async (req, res, next) => {
  try {
    const { usuario, password, empresaId } = req.body;
    if (!usuario || !password) {
      return res.status(400).json({ error: 'usuario y password requeridos' });
    }

    const empId = String(empresaId || 'default').trim();
    // Tabla usuario del análisis KNSPOS ELECTRONICA en la base de datos de esa empresa
    const safeUsuario = String(usuario).replace(/'/g, "''");
    const rows = await query(`SELECT * FROM usuario WHERE NOMBRE_USU = '${safeUsuario}'`, [], empId);
    if (!rows.length) {
      return res.status(401).json({ error: 'credenciales inválidas' });
    }

    const ok = rows[0].CLAVE_USU === password;
    if (!ok) {
      return res.status(401).json({ error: 'credenciales inválidas' });
    }

    const token = jwt.sign(
      { sub: String(rows[0].CODIGO_USU), usuario: rows[0].NOMBRE_USU, rol: 'user', empresaId: empId },
      JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES || '8h' }
    );

    // Obtener la URL remota de la empresa si tiene túnel propio configurado
    let redirectUrl = null;
    const { getEmpresasMap } = require('../db/hfsql');
    if (typeof getEmpresasMap === 'function') {
      const map = getEmpresasMap();
      if (map[empId] && map[empId].url && map[empId].url.trim()) {
        redirectUrl = map[empId].url.trim();
      }
    }

    res.json({ token, redirectUrl });
  } catch (err) {
    next(err);
  }
});

module.exports = router;