const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  const f1 = '2025-08-01';
  const f2 = '2025-08-07';

  // Helper
  const runQuery = (label, sql) => {
    console.log('\n===', label, '===');
    console.log(sql);
    connection.query(sql, (err, result) => {
      if (err) { console.log('ERROR:', err.message.split('\n')[0]); }
      else {
        const rows = Array.isArray(result) ? result : (result && result.rows) || [];
        console.log('Resultado:', JSON.stringify(rows));
      }
    });
  };

  // 1. transaccion - que FECHA_T tiene
  runQuery('transaccion - fechas disponibles',
    `SELECT DISTINCT FECHA_T FROM transaccion WHERE FECHA_T BETWEEN '${f1}' AND '${f2}'`);

  // 2. transaccion - conteo
  runQuery('transaccion - conteo en rango',
    `SELECT COUNT(*) AS col FROM transaccion WHERE FECHA_T BETWEEN '${f1}' AND '${f2}'`);

  // 3. transaccion - muestra
  runQuery('transaccion - muestra',
    `SELECT CAJA, USUARIO, FPAGOEFECTIVO, VALORVENTA, FECHA_T FROM transaccion WHERE FECHA_T BETWEEN '${f1}' AND '${f2}'`);

  // 4. transaccion - efectivo
  runQuery('transaccion - EFECTIVO en rango',
    `SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T BETWEEN '${f1}' AND '${f2}' AND FPAGOEFECTIVO = 'EFECTIVO'`);

  // 5. transaccion - sin filtro fecha
  runQuery('transaccion - TODAS las fechas',
    `SELECT MIN(FECHA_T) AS minf, MAX(FECHA_T) AS maxf, COUNT(*) AS col FROM transaccion`);

  // 6. TRANSA_ARTICULO
  runQuery('TRANSA_ARTICULO - conteo en rango',
    `SELECT COUNT(*) AS col FROM TRANSA_ARTICULO WHERE VFECHA BETWEEN '${f1}' AND '${f2}'`);

  setTimeout(() => connection.close(), 2000);
});