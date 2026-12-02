const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) {
    console.log('ERROR CONEXION:', err.message);
    process.exit(1);
  }
  console.log('CONEXION EXITOSA');
  
  // Probar tabla transaccion sin WHERE
  connection.query('SELECT COUNT(*) AS col FROM transaccion', (err, result) => {
    if (err) {
      console.log('ERROR QUERY:', err.message);
      connection.close();
      process.exit(1);
    }
    console.log('Resultado:', JSON.stringify(result, null, 2));
    
    // Probar descripción de tabla
    connection.query('DESC transaccion', (err2, desc) => {
      if (err2) {
        console.log('ERROR DESC:', err2.message);
      } else {
        console.log('Columnas transaccion:', JSON.stringify(desc, null, 2));
      }
      connection.close();
    });
  });
});