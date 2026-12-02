const odbc = require('odbc');
const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR:', err.message); process.exit(1); }
  connection.query(`SELECT * FROM ARTICULOS`, (err, result) => {
    if (err) { console.log('ERROR:', err.message); process.exit(1); }
    const rows = Array.isArray(result) ? result : (result && result.rows) || [];
    const safe = rows.map(r => { const o = {}; for (const k of Object.keys(r)) { o[k] = typeof r[k] === 'bigint' ? r[k].toString() : r[k]; } return o; });
    console.log(JSON.stringify(safe.slice(0, 5), null, 2));
    connection.close();
  });
});