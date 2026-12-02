const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) {
    console.log('ERROR CONEXION:', err.message);
    process.exit(1);
  }
  console.log('CONEXION EXITOSA');
  
  const queries = [
    'SELECT 1',
    'SELECT * FROM transaccion',
    'SELECT * FROM transaccion LIMIT 5',
    'SELECT COUNT(*) FROM transaccion',
    'SELECT * FROM transaccion WHERE 1=0',
    'SELECT * FROM caja',
    'SELECT * FROM usuario',
    'SELECT * FROM gastos',
  ];
  
  let i = 0;
  function runNext() {
    if (i >= queries.length) {
      connection.close();
      return;
    }
    const sql = queries[i];
    console.log(`\n--- Query ${i+1}: ${sql}`);
    connection.query(sql, (err, result) => {
      if (err) {
        console.log('ERROR:', err.message);
      } else {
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