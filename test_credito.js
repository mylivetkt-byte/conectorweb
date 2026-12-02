const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  const queries = [
    'SELECT COUNT(*) AS col FROM CREDITO',
    'SELECT DISTINCT USUARIO FROM CREDITO',
    'SELECT DISTINCT CAJA FROM CREDITO',
    'SELECT DISTINCT FPAGOEFECTIVO FROM CREDITO',
    'SELECT SUM(VALORVENTA) AS col FROM CREDITO',
  ];

  let i = 0;
  function runNext() {
    if (i >= queries.length) { connection.close(); return; }
    const sql = queries[i];
    console.log(`\n--- Query ${i+1}: ${sql}`);
    connection.query(sql, (err, result) => {
      if (err) { 
        console.log('ERROR:', err.message.split('\n')[0]);
        if (err.odbcErrors && err.odbcErrors[0]) {
          const msg = err.odbcErrors[0].message.split('\n').find(l => l.includes('desconocido') || l.includes('Error detectado'));
          if (msg) console.log('  DETALLE:', msg.trim());
        }
      }
      else {
        const rows = Array.isArray(result) ? result : (result && result.rows) || [];
        console.log('OK, filas:', rows.length);
        if (rows.length > 0 && rows.length <= 20) rows.forEach(r => console.log('  ', JSON.stringify(r)));
      }
      i++;
      runNext();
    });
  }
  runNext();
});