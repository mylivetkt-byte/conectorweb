const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  const queries = [
    // 1. SUM simple sin fecha
    'SELECT SUM(VALORVENTA) AS col FROM transaccion',
    // 2. SUM con fecha LIKE
    "SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T LIKE '2025-08%'",
    // 3. SUM con CAST
    "SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE CAST(FECHA_T AS DATE) BETWEEN '2025-08-01' AND '2025-08-07'",
    // 4. SUM con LEFT
    "SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE LEFT(FECHA_T,10) BETWEEN '2025-08-01' AND '2025-08-07'",
    // 5. SUM con >= y <
    "SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T >= '2025-08-01' AND FECHA_T < '2025-08-08'",
    // 6. SUM con BETWEEN usando formato timestamp
    "SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T BETWEEN '2025-08-01 00:00:00' AND '2025-08-07 23:59:59'",
    // 7. SUM con DISTINCT fechas
    "SELECT DISTINCT FECHA_T FROM transaccion WHERE FECHA_T BETWEEN '2025-08-01' AND '2025-08-07'",
    // 8. SUM con DISTINCT fechas LEFT
    "SELECT DISTINCT LEFT(FECHA_T,10) FROM transaccion",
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
        console.log('OK:', JSON.stringify(rows));
      }
      i++;
      runNext();
    });
  }
  runNext();
});