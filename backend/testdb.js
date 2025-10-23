const oracledb = require('oracledb');

async function testDB() {
  try {
    oracledb.initOracleClient({ libDir: 'C:\Users\krish\Downloads\instantclient-basic-windows.x64-21.19.0.0.0dbru' });
    
    const connection = await oracledb.getConnection({
      user: "system",
      password: "system",
      connectString: "localhost/XEPDB1"
    });
    
    const result = await connection.execute(
      `SELECT * FROM ALUMNI WHERE email = :email AND password = :password`,
      { email: 'rohan.verma@cu.com', password: 'pass123' },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    
    console.log('✅ Database connection SUCCESS!');
    console.log('Query result:', result.rows);
    
    await connection.close();
  } catch (err) {
    console.error('❌ Database error:', err.message);
  }
}

testDB();
