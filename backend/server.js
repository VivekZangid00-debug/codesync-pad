const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');

const app = express();
app.use(cors());
app.use(express.json());

const db = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: 'vivek8769', // Single quotes ke beech apna MySQL root password daalein
  database: 'codesync_pad',
  waitForConnections: true,
  connectionLimit: 10,
});

app.post('/api/snippets/save', async (req, res) => {
  try {
    const { room_id, language, code } = req.body;
    await db.query(
      `INSERT INTO snippets (room_id, language, code)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE language = VALUES(language), code = VALUES(code)`,
      [room_id, language, code]
    );
    res.json({ success: true, message: 'Saved to MySQL!' });
  } catch (err) {
    console.error('Save Error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/snippets/:roomId', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT language, code FROM snippets WHERE room_id = ?',
      [req.params.roomId]
    );
    res.json(rows[0] || { code: '', language: 'javascript' });
  } catch (err) {
    console.error('Load Error:', err.message);
    res.status(500).json({ code: '', language: 'javascript', error: err.message });
  }
});

app.listen(5001, () => {
  console.log('Backend API (MySQL) running on http://localhost:5001');
});
