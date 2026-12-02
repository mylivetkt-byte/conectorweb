const odbc = require('odbc');

// Intenta conectar con la cadena ODBC dada y devuelve { ok, error? }.
async function testConnection(connectionString) {
  let connection;
  try {
    connection = await odbc.connect(connectionString);
    // Una query simple para forzar la conexión real
    const result = await connection.query('SELECT 1');
    const rows = Array.isArray(result) ? result : (result && result.rows) || [];
    return { ok: true, sample: rows[0] || {} };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  } finally {
    try {
      if (connection) await connection.close();
    } catch (_) {}
  }
}

module.exports = { testConnection };