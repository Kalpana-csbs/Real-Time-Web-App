const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'chat.db');
const db = new sqlite3.Database(dbPath);

function initDb() {
    db.serialize(() => {
        db.run(`
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE,
                role TEXT DEFAULT 'user'
            )
        `);

        db.run(`
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room TEXT,
                username TEXT,
                role TEXT,
                text TEXT,
                created_at INTEGER
            )
        `);

        db.run(`
            CREATE TABLE IF NOT EXISTS presence (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT,
                room TEXT,
                online INTEGER
            )
        `);

        // Add sample users and messages for team room-1 if they don't exist
        db.get(`SELECT COUNT(*) as count FROM users`, (err, row) => {
            if (!err && row.count === 0) {
                // Create sample users
                db.run(`INSERT INTO users (username, role) VALUES ('Alex', 'admin')`);
                db.run(`INSERT INTO users (username, role) VALUES ('Sarah', 'user')`);
                db.run(`INSERT INTO users (username, role) VALUES ('Mike', 'user')`);
                db.run(`INSERT INTO users (username, role) VALUES ('Emma', 'user')`);
                db.run(`INSERT INTO users (username, role) VALUES ('James', 'user')`);
            }
        });

        db.get(`SELECT COUNT(*) as count FROM messages WHERE room = 'team room-1'`, (err, row) => {
            if (!err && row.count === 0) {
                const baseTime = Date.now() - 3600000; // 1 hour ago
                const sampleMessages = [
                    { username: 'Alex', role: 'admin', text: 'Welcome to Team Room 1! 👋', offset: 0 },
                    { username: 'Sarah', role: 'user', text: 'Hey everyone! Excited to collaborate here', offset: 120000 },
                    { username: 'Alex', role: 'admin', text: 'Great to have you! Feel free to share ideas anytime', offset: 180000 },
                    { username: 'Mike', role: 'user', text: 'This real-time chat is amazing! 🚀', offset: 300000 },
                    { username: 'Sarah', role: 'user', text: 'Absolutely! The UI looks fantastic too', offset: 420000 },
                    { username: 'Emma', role: 'user', text: 'I love the real-time updates! So smooth 💫', offset: 480000 },
                    { username: 'Alex', role: 'admin', text: 'Thanks! We can collaborate on projects here in real-time', offset: 540000 },
                    { username: 'Mike', role: 'user', text: 'Quick question - can we create private rooms too?', offset: 720000 },
                    { username: 'Alex', role: 'admin', text: 'Yes! Just enter a unique room name when joining', offset: 780000 },
                    { username: 'James', role: 'user', text: 'This is perfect for team collaboration! 🎯', offset: 840000 },
                    { username: 'Sarah', role: 'user', text: 'Love the message persistence feature! 💯', offset: 900000 },
                    { username: 'Emma', role: 'user', text: 'See you all later! Keep building great things! 🚀', offset: 1020000 }
                ];

                sampleMessages.forEach(msg => {
                    db.run(
                        `INSERT INTO messages (room, username, role, text, created_at) VALUES (?, ?, ?, ?, ?)`,
                        ['team room-1', msg.username, msg.role, msg.text, baseTime + msg.offset]
                    );
                });
            }
        });

        // Add some sample users as online in team room-1
        db.get(`SELECT COUNT(*) as count FROM presence WHERE room = 'team room-1'`, (err, row) => {
            if (!err && row.count === 0) {
                db.run(`INSERT INTO presence (username, room, online) VALUES ('Alex', 'team room-1', 1)`);
                db.run(`INSERT INTO presence (username, room, online) VALUES ('Sarah', 'team room-1', 1)`);
                db.run(`INSERT INTO presence (username, room, online) VALUES ('Mike', 'team room-1', 1)`);
            }
        });
    });
}

function run(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) reject(err);
            else resolve(this);
        });
    });
}

function all(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function get(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

async function saveMessage({ room, username, role, text }) {
    const createdAt = Date.now();
    const result = await run(
        `INSERT INTO messages (room, username, role, text, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [room, username, role, text, createdAt]
    );

    return {
        id: result.lastID,
        room,
        username,
        role,
        text,
        created_at: createdAt
    };
}

async function getRecentMessages(room, limit = 50) {
    const rows = await all(
        `SELECT id, room, username, role, text, created_at
         FROM messages
         WHERE room = ?
         ORDER BY created_at DESC
         LIMIT ?`,
        [room, limit]
    );
    return rows.reverse();
}

async function upsertUserPresence(username, room, online) {
    const row = await get(
        `SELECT id FROM presence WHERE username = ? AND room = ?`,
        [username, room]
    );

    if (row) {
        await run(
            `UPDATE presence SET online = ? WHERE id = ?`,
            [online ? 1 : 0, row.id]
        );
    } else {
        await run(
            `INSERT INTO presence (username, room, online)
             VALUES (?, ?, ?)`,
            [username, room, online ? 1 : 0]
        );
    }
}

async function removeUserPresence(username, room) {
    await run(
        `UPDATE presence SET online = 0 WHERE username = ? AND room = ?`,
        [username, room]
    );
}

async function getRoomUsers(room) {
    return all(
        `SELECT DISTINCT username
         FROM presence
         WHERE room = ? AND online = 1`,
        [room]
    );
}

async function setUserRole(username) {
    const existing = await get(
        `SELECT role FROM users WHERE username = ?`,
        [username]
    );
    if (existing) return existing.role;

    const countRow = await get(
        `SELECT COUNT(*) AS count FROM users`,
        []
    );
    const isFirstUser = countRow.count === 0;
    const role = isFirstUser ? 'admin' : 'user';

    await run(
        `INSERT INTO users (username, role) VALUES (?, ?)`,
        [username, role]
    );

    return role;
}

async function getUserRole(username) {
    const row = await get(
        `SELECT role FROM users WHERE username = ?`,
        [username]
    );
    return row ? row.role : 'user';
}

async function deleteMessage(id, room) {
    const row = await get(
        `SELECT id FROM messages WHERE id = ? AND room = ?`,
        [id, room]
    );
    if (!row) return false;

    await run(
        `DELETE FROM messages WHERE id = ?`,
        [id]
    );
    return true;
}

async function getMessageById(id, room) {
    return get(
        `SELECT id, room, username, role, text, created_at FROM messages WHERE id = ? AND room = ?`,
        [id, room]
    );
}

module.exports = {
    initDb,
    saveMessage,
    getRecentMessages,
    upsertUserPresence,
    removeUserPresence,
    getRoomUsers,
    setUserRole,
    getUserRole,
    deleteMessage,
    getMessageById
};