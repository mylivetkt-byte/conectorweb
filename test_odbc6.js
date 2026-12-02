const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO copia;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  // First get columns
  console.log('\n--- Getting columns from transaccion1 ---');
  connection.query('SELECT * FROM transaccion1', (err, result) => {
    if (err) { console.log('ERROR:', err.message.split('\n')[0]); process.exit(1); }
    const rows = Array.isArray(result) ? result : (result && result.rows) || [];
    console.log('Filas:', rows.length);
    if (rows.length > 0) {
      console.log('Columnas:', Object.keys(rows[0]));
      console.log('Primera fila:', JSON.stringify(rows[0], null, 2));
    }
    
    // Now test summary queries
    console.log('\n--- Testing summary queries on transaccion1 ---');
    
    // Test 1: Check FECHA_T column exists
    const q1 = "SELECT COUNT(*) AS col FROM transaccion1 WHERE FECHA_T BETWEEN '2026-10-01' AND '2026-11-30'";
    console.log('\n1. Query:', q1);
    connection.query(q1, (err2, result2) => {
      if (err2) { console.log('ERROR:', err2.message.split('\n')[0]); }
      else { console.log('OK:', JSON.stringify(result2)); }
      
      // Test 2: Check RECIBI column exists in transaccion1
      const q2 = "SELECT SUM(RECIBI) AS col FROM transaccion1 WHERE FECHA_T BETWEEN '2026-10-01' AND '2026-11-30'";
      console.log('\n2. Query:', q2);
      connection.query(q2, (err3, result3) => {
        if (err3) { console.log('ERROR:', err3.message.split('\n')[0]); }
        else { console.log('OK:', JSON.stringify(result3)); }
        
        // Test 3: Check FECHA column in transaccion1
        const q3 = "SELECT SUM(VALORSALIDA) AS col FROM transaccion1 WHERE FECHA BETWEEN '2026-10-01' AND '2026-11-30'";
        console.log('\n3. Query:', q3);
        connection.query(q3, (err4, result4) => {
          if (err4) { console.log('ERROR:', err4.message.split('\n')[0]); }
          else { console.log('OK:', JSON.stringify(result4)); }
          
          // Test 4: Check CREDITO table
          console.log('\n4. SELECT * FROM CREDITO LIMIT 1');
          connection.query('SELECT * FROM CREDITO', (err5, result5) => {
            if (err5) { console.log('ERROR CREDITO:', err5.message.split('\n')[0]); }
            else { console.log('OK CREDITO:', JSON.stringify(result5)); }
            
            connection.close();
          });
        });
      });
    });
  });
});