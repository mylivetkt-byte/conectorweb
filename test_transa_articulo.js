const odbc = require('odbc');

const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

BigInt.prototype.toJSON = function() { return this.toString(); };

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR CONEXION:', err.message); process.exit(1); }
  console.log('CONEXION EXITOSA');

  // Ver columnas de TRANSA_ARTICULO
  console.log('\n--- Columnas de TRANSA_ARTICULO ---');
  connection.query('SELECT * FROM TRANSA_ARTICULO WHERE 1=0', (err, result) => {
    if (err) { console.log('ERROR:', err.message.split('\n')[0]); process.exit(1); }
    const rows = Array.isArray(result) ? result : (result && result.rows) || [];
    console.log('Filas:', rows.length);
    
    // Sample de datos
    connection.query('SELECT COUNT(*) AS col FROM TRANSA_ARTICULO', (err2, result2) => {
      if (err2) { console.log('ERROR COUNT:', err2.message.split('\n')[0]); process.exit(1); }
      const rows2 = Array.isArray(result2) ? result2 : (result2 && result2.rows) || [];
      console.log('Total TRANSA_ARTICULO:', JSON.stringify(rows2));
      
      connection.query('SELECT * FROM TRANSA_ARTICULO LIMIT 5', (err3, result3) => {
        if (err3) { console.log('ERROR SAMPLE:', err3.message.split('\n')[0]); process.exit(1); }
        const rows3 = Array.isArray(result3) ? result3 : (result3 && result3.rows) || [];
        console.log('Sample TRANSA_ARTICULO:', JSON.stringify(rows3, null, 2));
        
        // Ver columnas de ubica
        console.log('\n--- Columnas de ubica ---');
        connection.query('SELECT * FROM ubica WHERE 1=0', (err4, result4) => {
          if (err4) { console.log('ERROR:', err4.message.split('\n')[0]); process.exit(1); }
          const rows4 = Array.isArray(result4) ? result4 : (result4 && result4.rows) || [];
          console.log('Filas:', rows4.length);
          
          connection.query('SELECT COUNT(*) AS col FROM ubica', (err5, result5) => {
            if (err5) { console.log('ERROR COUNT:', err5.message.split('\n')[0]); process.exit(1); }
            const rows5 = Array.isArray(result5) ? result5 : (result5 && result5.rows) || [];
            console.log('Total ubica:', JSON.stringify(rows5));
            
            connection.query('SELECT * FROM ubica LIMIT 5', (err6, result6) => {
              if (err6) { console.log('ERROR SAMPLE:', err6.message.split('\n')[0]); process.exit(1); }
              const rows6 = Array.isArray(result6) ? result6 : (result6 && result6.rows) || [];
              console.log('Sample ubica:', JSON.stringify(rows6, null, 2));
              
              connection.close();
            });
          });
        });
      });
    });
  });
});