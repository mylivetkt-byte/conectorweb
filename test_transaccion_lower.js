const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  // Probamos transaccion en minusculas con la query de ventas efectivo del usuario
  const sql = `
    SELECT SUM(VALORVENTA) AS col FROM transaccion
    WHERE FECHA_T BETWEEN '2026-01-01' AND '2026-12-31'
    AND FPAGOEFECTIVO = 'EFECTIVO'`;
  console.log('Query:', sql);
  connection.query(sql, (err, result) => {
    if (err) { console.log('ERROR:', err.message.split('\n')[0]); process.exit(1); }
    const rows = Array.isArray(result) ? result : (result && result.rows) || [];
    console.log('OK, filas:', rows.length);
    if (rows.length > 0) console.log('Resultado:', JSON.stringify(rows[0]));
    
    // Probar query de otras formas (UNION ALL)
    const sql2 = `
      SELECT SUM(VALOR) AS col FROM (
        SELECT VALORVENTA AS VALOR FROM transaccion WHERE FECHA_T BETWEEN '2026-01-01' AND '2026-12-31' AND FPAGOEFECTIVO <> 'EFECTIVO' AND FPAGOEFECTIVO <> 'CREDITO'
        UNION ALL
        SELECT VALOR AS VALOR FROM MEDIOPAGO2 WHERE FECHA BETWEEN '2026-01-01' AND '2026-12-31'
      ) AS t`;
    console.log('\nQuery UNION ALL:', sql2);
    connection.query(sql2, (err2, result2) => {
      if (err2) { console.log('ERROR UNION:', err2.message.split('\n')[0]); process.exit(1); }
      const rows2 = Array.isArray(result2) ? result2 : (result2 && result2.rows) || [];
      console.log('OK, filas:', rows2.length);
      if (rows2.length > 0) console.log('Resultado:', JSON.stringify(rows2[0]));
      
      // Probar gastos
      const sql3 = "SELECT SUM(VALORSALIDA) AS col FROM gastos WHERE LEFT(FECHA,8) BETWEEN '20260101' AND '20261231'";
      console.log('\nQuery gastos:', sql3);
      connection.query(sql3, (err3, result3) => {
        if (err3) { console.log('ERROR GASTOS:', err3.message.split('\n')[0]); process.exit(1); }
        const rows3 = Array.isArray(result3) ? result3 : (result3 && result3.rows) || [];
        console.log('OK, filas:', rows3.length);
        if (rows3.length > 0) console.log('Resultado:', JSON.stringify(rows3[0]));
        
        connection.close();
      });
    });
  });
});