const jwt = require('jsonwebtoken');

module.exports = (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'token requerido' });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret-change-me');
    // Asignar empresaId activa de la sesión o del header
    req.empresaId = req.headers['x-empresa-id'] || req.user.empresaId || 'default';
    next();
  } catch (err) {
    res.status(401).json({ error: 'token inválido o expirado' });
  }
};
