const odbc = require('odbc');
const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR:', err.message); process.exit(1); }
  
  // Listar todas las tablas conocidas en el sistema
  connection.query("SELECT DISTINCT TRIM(TABLE_NAME) AS tbl FROM SYSTEM_TABLES ORDER BY tbl", (e, r) => {
    const rows = Array.isArray(r) ? r : (r && r.rows) || [];
    console.log('Tablas del sistema:', JSON.stringify(rows));
  });
  
  // Probar con nombres conocidos
  const knownTables = ['NOTADEINVENTARIO', 'INVENTARIO', 'ARTICULOS', 'TABLA_NOTADEINVENTARIO', 'USUARIO', 'CLIENTES'];
  knownTables.forEach(tbl => {
    connection.query(`SELECT COUNT(*) AS cnt FROM ${tbl}`, (e2, r2) => {
      const rows2 = Array.isArray(r2) ? r2 : (r2 && r2.rows) || [];
      console.log(`Tabla ${tbl}: ${rows2.length > 0 ? rows2[0].cnt : 'no existe'} registros`);
    });
  });
});