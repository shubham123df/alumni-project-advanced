const oracledb = require('oracledb');

try {
  // It's recommended to move the Instant Client to a simple path like 'C:\\oracle\\instantclient'
  oracledb.initOracleClient({ libDir: 'C:\\Users\\krish\\Downloads\\instantclient-basic-windows.x64-21.19.0.0.0dbru' });
} catch (err) {
  // This error is informational if the app falls back to Thin mode.
  console.error("Oracle Client init error:", err);
}

const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const port = 3000;

// --- Middleware ---
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// --- ORACLE DB CONFIGURATION ---
const dbConfig = {
  user: "system",
  password: "system", // Ensure this is your correct Oracle password
  connectString: "localhost/XEPDB1"
};

function formatDate(dateString) {
  if (!dateString) return 'Present';
  const d = new Date(dateString);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

// === API ENDPOINTS ===

// 1. LOGIN ENDPOINT
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password required' });
  }
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    const result = await connection.execute(
      `SELECT alumni_id, first_name, last_name, headline 
       FROM "SYSTEM"."ALUMNI"
       WHERE email = :email AND password = :password`,
      { email, password },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (result.rows.length > 0) {
      res.json({ success: true, user: result.rows[0] });
    } else {
      res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Database error' });
  } finally {
    if (connection) await connection.close();
  }
});

// 2. DIRECTORY - GET ALL ALUMNI
app.get('/api/directory', async (req, res) => {
  const currentUserId = req.query.currentUserId;
  const searchTerm = req.query.search || '';
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    const result = await connection.execute(
      `SELECT alumni_id, first_name, last_name, headline, profile_pic_url
       FROM "SYSTEM"."ALUMNI"
       WHERE (LOWER(first_name) LIKE :term OR LOWER(last_name) LIKE :term)
         AND alumni_id != :currentUserId
       ORDER BY first_name`,
      { term: `%${searchTerm.toLowerCase()}%`, currentUserId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Directory error:', err);
    res.status(500).json({ message: 'Database error' });
  } finally {
    if (connection) await connection.close();
  }
});

// 3. GET PROFILE DETAILS
app.get('/api/profile/:id', async (req, res) => {
  const profileId = req.params.id;
  const currentUserId = req.query.currentUserId;
  if (!profileId || !currentUserId) {
    return res.status(400).json({ message: 'Missing IDs' });
  }
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    const profileRes = await connection.execute(
      `SELECT * FROM "SYSTEM"."ALUMNI" WHERE alumni_id = :id`,
      [profileId],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (profileRes.rows.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }
    const expRes = await connection.execute(
      `SELECT * FROM "SYSTEM"."WORK_EXPERIENCE" 
       WHERE alumni_id = :id 
       ORDER BY start_date DESC`,
      [profileId],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const experience = expRes.rows.map(exp => ({
      ...exp,
      START_DATE_FORMATTED: formatDate(exp.START_DATE),
      END_DATE_FORMATTED: formatDate(exp.END_DATE)
    }));
    const connRes = await connection.execute(
      `SELECT status, requester_id
       FROM "SYSTEM"."CONNECTIONS"
       WHERE (requester_id = :currentUserId AND receiver_id = :profileId)
          OR (requester_id = :profileId AND receiver_id = :currentUserId)`,
      { currentUserId, profileId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    let connectionStatus = 'none';
    if (connRes.rows.length > 0) {
      const conn = connRes.rows[0];
      if (conn.STATUS === 'accepted') {
        connectionStatus = 'accepted';
      } else if (conn.STATUS === 'pending' && conn.REQUESTER_ID == currentUserId) {
        connectionStatus = 'pending_you_sent';
      } else if (conn.STATUS === 'pending' && conn.REQUESTER_ID == profileId) {
        connectionStatus = 'pending_they_sent';
      }
    }
    res.json({
      profile: profileRes.rows[0],
      experience,
      connectionStatus
    });
  } catch (err) {
    console.error('Profile error:', err);
    res.status(500).json({ message: 'Database error' });
  } finally {
    if (connection) await connection.close();
  }
});

// 4. GET MUTUAL CONNECTIONS
app.get('/api/mutual', async (req, res) => {
  const user1Id = req.query.user1;
  const user2Id = req.query.user2;
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    const mutualRes = await connection.execute(
      `(SELECT receiver_id FROM "SYSTEM"."CONNECTIONS" WHERE requester_id = :user1Id AND status = 'accepted'
        UNION
        SELECT requester_id FROM "SYSTEM"."CONNECTIONS" WHERE receiver_id = :user1Id AND status = 'accepted')
       INTERSECT
       (SELECT receiver_id FROM "SYSTEM"."CONNECTIONS" WHERE requester_id = :user2Id AND status = 'accepted'
        UNION
        SELECT requester_id FROM "SYSTEM"."CONNECTIONS" WHERE receiver_id = :user2Id AND status = 'accepted')`,
      { user1Id, user2Id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(mutualRes.rows);
  } catch (err) {
    console.error('Mutual error:', err);
    res.status(500).json({ message: 'Database error' });
  } finally {
    if (connection) await connection.close();
  }
});

// 5. SEND CONNECTION REQUEST
app.post('/api/connect', async (req, res) => {
  const { requesterId, receiverId } = req.body;
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    await connection.execute(
      `INSERT INTO "SYSTEM"."CONNECTIONS" (requester_id, receiver_id, status)
       VALUES (:requesterId, :receiverId, 'pending')`,
      { requesterId, receiverId },
      { autoCommit: true }
    );
    res.status(201).json({ success: true, status: 'pending_you_sent' });
  } catch (err) {
    console.error('Connect error:', err);
    res.status(500).json({ message: 'Database error' });
  } finally {
    if (connection) await connection.close();
  }
});

// 6. ACCEPT CONNECTION REQUEST
app.put('/api/accept', async (req, res) => {
  const { requesterId, receiverId } = req.body;
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    await connection.execute(
      `UPDATE "SYSTEM"."CONNECTIONS"
       SET status = 'accepted'
       WHERE requester_id = :requesterId AND receiver_id = :receiverId`,
      { requesterId, receiverId },
      { autoCommit: true }
    );
    res.json({ success: true, status: 'accepted' });
  } catch (err) {
    console.error('Accept error:', err);
    res.status(500).json({ message: 'Database error' });
  } finally {
    if (connection) await connection.close();
  }
});

// Start server
app.listen(port, () => {
  console.log(`\n✅ Backend server running at http://localhost:${port}`);
  console.log('📁 Serving frontend from: ../frontend\n');
});


