/**
 * Database initialization module.
 * Reads schema.sql, creates tables, and seeds sample data if empty.
 */

const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

/**
 * Initialize the SQLite database: create tables and seed data.
 * @param {string} dbPath - Path to the SQLite database file.
 * @returns {DatabaseSync} The initialized database instance.
 */
function initDatabase(dbPath) {
  // Ensure the directory for the DB file exists
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);

  // Enable WAL mode and foreign keys
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Read and execute schema
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schema);

  // Seed data if the users table is empty
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (userCount.count === 0) {
    seedData(db);
  }

  console.log('[DB] Database initialized successfully.');
  return db;
}

/**
 * Seed the database with sample data.
 * @param {Database} db
 */
function seedData(db) {
  console.log('[DB] Seeding sample data...');

  const SALT_ROUNDS = 10;

  // --- Admin user ---
  const adminHash = bcrypt.hashSync('admin123', SALT_ROUNDS);
  const insertUser = db.prepare(`
    INSERT INTO users (email, password_hash, name, username, department, year, role)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run('admin@college.edu', adminHash, 'Admin', 'admin', 'Administration', '', 'admin');

  // --- Sample students ---
  const studentHash = bcrypt.hashSync('password123', SALT_ROUNDS);

  insertUser.run('rahul.sharma@college.edu', studentHash, 'Rahul Sharma', 'rahul_sharma', 'Computer Science', '3rd Year', 'student');
  insertUser.run('priya.patel@college.edu', studentHash, 'Priya Patel', 'priya_patel', 'Electronics', '2nd Year', 'student');
  insertUser.run('amit.kumar@college.ac.in', studentHash, 'Amit Kumar', 'amit_kumar', 'Mechanical', '4th Year', 'student');

  // --- Sample posts ---
  const insertPost = db.prepare(`
    INSERT INTO posts (user_id, is_anonymous, tag, content) VALUES (?, ?, ?, ?)
  `);

  insertPost.run(2, 0, 'Academic Help', 'Can anyone share notes for Data Structures? I missed the last few lectures and the mid-sem is coming up. Any help would be appreciated! 📚');
  insertPost.run(3, 0, 'Events', 'TechFest 2024 registrations are now open! 🎉 There are events in coding, robotics, and design. Last date to register is next Friday. Who\'s joining?');
  insertPost.run(4, 1, 'Internships', 'Just got selected for a summer internship at a top tech company! Here are some tips for cracking the interview: 1) Focus on DSA 2) Build projects 3) Practice mock interviews. Good luck everyone! 💪');

  // --- Sample likes ---
  const insertLike = db.prepare('INSERT INTO likes (user_id, post_id) VALUES (?, ?)');
  insertLike.run(3, 1);
  insertLike.run(4, 1);
  insertLike.run(2, 2);
  insertLike.run(4, 2);
  insertLike.run(2, 3);
  insertLike.run(3, 3);

  // --- Sample comments ---
  const insertComment = db.prepare('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)');
  insertComment.run(1, 3, 'I have the notes! Will share them on the library section.');
  insertComment.run(2, 4, 'Count me in! Registering for the coding event.');
  insertComment.run(3, 2, 'This is really helpful, thanks for sharing!');

  // --- Sample resources ---
  const insertResource = db.prepare(`
    INSERT INTO resources (title, subject, type, file_path, download_count, uploaded_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertResource.run('Data Structures Complete Notes', 'Computer Science', 'Notes', '/uploads/ds-notes.pdf', 145, 2);
  insertResource.run('Engineering Mathematics PYQ 2023', 'Mathematics', 'PYQ', '/uploads/math-pyq-2023.pdf', 89, 3);
  insertResource.run('Physics Lab Manual', 'Physics', 'Lab Manual', '/uploads/physics-lab.pdf', 67, 4);

  // --- Sample marketplace items ---
  const insertItem = db.prepare(`
    INSERT INTO marketplace (title, description, category, price, seller_id, is_sold)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertItem.run('Engineering Graphics Drawing Board', 'Used for one semester, in great condition. Comes with mini drafter.', 'Supplies', 450, 2, 0);
  insertItem.run('Scientific Calculator (Casio fx-991EX)', 'Barely used, perfect for exams. Original box included.', 'Electronics', 800, 3, 0);

  // --- Sample notifications ---
  const insertNotification = db.prepare(`
    INSERT INTO notifications (user_id, message) VALUES (?, ?)
  `);

  insertNotification.run(2, 'Priya Patel liked your post about Data Structures notes.');
  insertNotification.run(2, 'Amit Kumar commented on your post.');
  insertNotification.run(3, 'Rahul Sharma liked your TechFest post.');

  console.log('[DB] Sample data seeded successfully.');
}

module.exports = { initDatabase };
