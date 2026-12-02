const odbc = require('odbc');
const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR:', err.message); process.exit(1); }
  connection.query(`SELECT DISTINCT LEFT(FECHA_T,10) as f FROM transaccion WHERE FECHA_T >= '2026-10-01' ORDER BY f`, (err, result) => {
    if (err) { console.log('ERROR:', err.message); process.exit(1); }
    const rows = Array.isArray(result) ? result : (result && result.rows) || [];
    console.log('Fechas transaccion octubre 2026:', JSON.stringify(rows));
    connection.close();
  });
});