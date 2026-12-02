const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  const f1 = "'2026-01-01'";
  const f2 = "'2026-12-31'";
  const c = ""; // sin filtro caja
  const u = ""; // sin filtro usuario

  const queries = [
    // 1. ventas_efectivo
    `SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T BETWEEN ${f1} AND ${f2} ${c} ${u} AND FPAGOEFECTIVO = 'EFECTIVO'`,
    // 2. credito
    `SELECT SUM(VALORVENTA) AS col FROM CREDITO WHERE FECHA_T BETWEEN ${f1} AND ${f2} ${c} ${u} AND FPAGOEFECTIVO = 'CREDITO'`,
    // 3. otras_formas UNION ALL
    `SELECT SUM(VALOR) AS col FROM (SELECT VALORVENTA AS VALOR FROM transaccion WHERE FECHA_T BETWEEN ${f1} AND ${f2} ${c} ${u} AND FPAGOEFECTIVO <> 'EFECTIVO' AND FPAGOEFECTIVO <> 'CREDITO' UNION ALL SELECT VALOR AS VALOR FROM MEDIOPAGO2 WHERE FECHA BETWEEN ${f1} AND ${f2} ${c} ${u}) AS t`,
    // 4. gastos
    `SELECT SUM(VALORSALIDA) AS col FROM gastos WHERE LEFT(FECHA,8) BETWEEN ${f1} AND ${f2} ${c} ${u}`,
    // 5. devoluciones
    `SELECT SUM(VALORVENTA) AS col FROM DEVOLUCION WHERE FECHA_T BETWEEN ${f1} AND ${f2} ${c} ${u}`,
    // 6. abonos
    `SELECT SUM(VALOR) AS col FROM ABO_CLI WHERE FECHA BETWEEN ${f1} AND ${f2} ${c} ${u}`,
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