const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  // Ver columnas de ABO_CLI
  console.log('\n--- Columnas de ABO_CLI ---');
  connection.query('SELECT * FROM ABO_CLI WHERE 1=0', (err, result) => {
    if (err) { console.log('ERROR:', err.message.split('\n')[0]); process.exit(1); }
    const rows = Array.isArray(result) ? result : (result && result.rows) || [];
    console.log('Filas:', rows.length);
    
    // Query count y sample
    connection.query('SELECT COUNT(*) AS col FROM ABO_CLI', (err2, result2) => {
      if (err2) { console.log('ERROR COUNT:', err2.message.split('\n')[0]); process.exit(1); }
      const rows2 = Array.isArray(result2) ? result2 : (result2 && result2.rows) || [];
      console.log('Total ABO_CLI:', JSON.stringify(rows2));
      
      // Sample de datos
      connection.query('SELECT * FROM ABO_CLI LIMIT 5', (err3, result3) => {
        if (err3) { console.log('ERROR SAMPLE:', err3.message.split('\n')[0]); process.exit(1); }
        const rows3 = Array.isArray(result3) ? result3 : (result3 && result3.rows) || [];
        console.log('Sample ABO_CLI:', JSON.stringify(rows3, null, 2));
        
        // Probar SUM(VALOR) con fecha
        connection.query("SELECT SUM(VALOR) AS col FROM ABO_CLI WHERE FECHA BETWEEN '2026-01-01' AND '2026-12-31'", (err4, result4) => {
          if (err4) { console.log('ERROR SUM:', err4.message.split('\n')[0]); process.exit(1); }
          const rows4 = Array.isArray(result4) ? result4 : (result4 && result4.rows) || [];
          console.log('SUM VALOR 2026:', JSON.stringify(rows4));
          
          // Probar SUM(VALOR) sin fecha
          connection.query('SELECT SUM(VALOR) AS col FROM ABO_CLI', (err5, result5) => {
            if (err5) { console.log('ERROR SUM ALL:', err5.message.split('\n')[0]); process.exit(1); }
            const rows5 = Array.isArray(result5) ? result5 : (result5 && result5.rows) || [];
            console.log('SUM VALOR ALL:', JSON.stringify(rows5));
            
            // Probar SUM(VALOR) con DISTINCT USUARIO/CAJA
            connection.query("SELECT USUARIO, CAJA, SUM(VALOR) AS total FROM ABO_CLI GROUP BY USUARIO, CAJA", (err6, result6) => {
              if (err6) { console.log('ERROR GROUP:', err6.message.split('\n')[0]); process.exit(1); }
              const rows6 = Array.isArray(result6) ? result6 : (result6 && result6.rows) || [];
              console.log('GROUP USUARIO/CAJA:', JSON.stringify(rows6, null, 2));
              
              connection.close();
            });
          });
        });
      });
    });
  });
});