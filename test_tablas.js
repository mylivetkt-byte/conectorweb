const odbc = require('odbc');
const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR:', err.message); process.exit(1); }
  
  // Verificar tablas existentes
  connection.query("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'TABLE'", (e, r) => {
    const rows = Array.isArray(r) ? r : (r && r.rows) || [];
    console.log('Tablas existentes:', JSON.stringify(rows.map(x => x.TABLE_NAME)));
    
    // Verificar estructura de ARTICULOS
    connection.query("SELECT * FROM ARTICULOS LIMIT 1", (e2, r2) => {
      const rows2 = Array.isArray(r2) ? r2 : (r2 && r2.rows) || [];
      console.log('ARTICULOS estructura:', rows2.length > 0 ? JSON.stringify(rows2[0]) : 'vacío');
    });
  });
});