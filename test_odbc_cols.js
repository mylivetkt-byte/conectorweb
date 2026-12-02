const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  // Probar columnas específicas de transaccion segú el usuario
  const queries = [
    'SELECT FPAGOEFECTIVO FROM transaccion',
    'SELECT OTRASFPAGO FROM transaccion', 
    'SELECT VALORVENTA FROM transaccion',
    'SELECT FECHA_T FROM transaccion',
    'SELECT DESCUENTO FROM transaccion',
    'SELECT RECIBI FROM transaccion',
    'SELECT SUM(FPAGOEFECTIVO) FROM transaccion',
    'SELECT SUM(VALORVENTA) FROM transaccion',
  ];

  let i = 0;
  function runNext() {
    if (i >= queries.length) { connection.close(); return; }
    const sql = queries[i];
    console.log(`\n--- Query ${i+1}: ${sql}`);
    connection.query(sql, (err, result) => {
      if (err) { console.log('ERROR:', err.message.split('\n')[0]); }
      else {
        const rows = Array.isArray(result) ? result : (result && result.rows) || [];
        console.log('OK, filas:', rows.length);
        if (rows.length > 0) console.log('Primera fila:', JSON.stringify(rows[0]));
      }
      i++;
      runNext();
    });
  }
  runNext();
});