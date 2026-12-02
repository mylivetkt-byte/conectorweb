const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  connection.query('SELECT COUNT(*) AS col FROM transaccion', (err, result) => {
    if (err) {
      console.log('ERROR COMPLETO:', JSON.stringify(err, null, 2));
      if (err.odbcErrors) {
        err.odbcErrors.forEach((e, i) => {
          console.log(`\nODBC Error ${i}:`);
          console.log('  state:', e.state);
          console.log('  code:', e.code);
          console.log('  message:', e.message);
        });
      }
    } else {
      console.log('OK:', JSON.stringify(result));
    }
    connection.close();
  });
});