const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  const queries = [
    // 1. Cuantos registros hay en transaccion (sin filtros)
    'SELECT COUNT(*) AS col FROM transaccion',
    // 2. Cuantos hay en el rango de fechas
    "SELECT COUNT(*) AS col FROM transaccion WHERE FECHA_T BETWEEN '2026-10-01' AND '2026-11-30'",
    // 3. Que fechas hay realmente (min y max)
    'SELECT MIN(FECHA_T) AS minf, MAX(FECHA_T) AS maxf FROM transaccion',
    // 4. Que usuarios hay
    'SELECT DISTINCT USUARIO FROM transaccion',
    // 5. Que cajas hay
    'SELECT DISTINCT CAJA FROM transaccion',
    // 6. Que formas de pago hay
    'SELECT DISTINCT FPAGOEFECTIVO FROM transaccion',
    // 7. Sample de datos reales
    'SELECT CAJA, USUARIO, FPAGOEFECTIVO, VALORVENTA, FECHA_T FROM transaccion',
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
        if (rows.length > 0 && rows.length <= 20) {
          rows.forEach(r => console.log('  ', JSON.stringify(r)));
        } else if (rows.length > 0) {
          console.log('  Primera:', JSON.stringify(rows[0]));
        }
      }
      i++;
      runNext();
    });
  }
  runNext();
});