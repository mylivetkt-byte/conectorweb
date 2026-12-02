const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, async (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  // Obtener columnas de caja
  const descCaja = await new Promise((resolve, reject) => {
    connection.query('SELECT * FROM caja', (err, result) => {
      if (err) return reject(err);
      const rows = Array.isArray(result) ? result : (result && result.rows) || [];
      resolve({ rows, err });
    });
  });
  if (descCaja.err) { console.log('Error caja:', descCaja.err.message); } else { console.log('Caja columns:', Object.keys(descCaja.rows[0] || {})); }

  // Listar tablas disponibles: usar INFORMATION_SCHEMA (común en ODBC HFSQL?)
  const tablas = await new Promise((resolve, reject) => {
    connection.query(
      "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE'",
      (err, result) => {
        if (err) return reject(err);
        const rows = Array.isArray(result) ? result : (result && result.rows) || [];
        resolve(rows.map(r => r.TABLE_NAME));
      }
    );
  });
  console.log('Tablas:', tablas);

  connection.close();
});

// Muy importante: serializar BigInt
BigInt.prototype.toJSON = function() { return this.toString(); };
