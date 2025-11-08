require("dotenv").config(); // ✅ Load environment variables from .env

const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(cors());
app.use(express.json());

// ✅ MySQL Connection (using environment variables)
const db = mysql.createConnection({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASS || "Sakshi@54835483",
  database: process.env.DB_NAME || "productivity_todo",
  charset: "utf8mb4",
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : false, // needed for cloud DBs like Planetscale
});

db.connect((err) => {
  if (err) {
    console.error("❌ Database connection failed:", err);
  } else {
    console.log("✅ Connected to MySQL database!");
    initializeDatabase();
  }
});

// ✅ Initialize database tables
function initializeDatabase() {
  const dropTables = [
    "DROP TABLE IF EXISTS subtasks",
    "DROP TABLE IF EXISTS tasks",
    "DROP TABLE IF EXISTS users",
  ];

  dropTables.forEach((query, index) => {
    setTimeout(() => {
      db.query(query, (err) => {
        if (err) console.error(`Error dropping table ${index}:`, err);
      });
    }, index * 100);
  });

  setTimeout(() => {
    createTables();
  }, 500);
}

function createTables() {
  const createUsersTable = `
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(255) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      theme VARCHAR(50) DEFAULT 'light',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `;

  const createTasksTable = `
    CREATE TABLE IF NOT EXISTS tasks (
      id VARCHAR(36) PRIMARY KEY,
      user_id INT NOT NULL,
      title VARCHAR(500) NOT NULL,
      description TEXT,
      category VARCHAR(100) DEFAULT 'important-urgent',
      priority VARCHAR(50) DEFAULT 'medium',
      due_date DATETIME NULL,
      completed BOOLEAN DEFAULT FALSE,
      completed_at DATETIME NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      notes TEXT,
      time_spent INT DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `;

  const createSubtasksTable = `
    CREATE TABLE IF NOT EXISTS subtasks (
      id VARCHAR(36) PRIMARY KEY,
      task_id VARCHAR(36) NOT NULL,
      title VARCHAR(500) NOT NULL,
      completed BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    )
  `;

  db.query(createUsersTable, (err) => {
    if (err) {
      console.error("Error creating users table:", err);
    } else {
      console.log("✅ Users table ready");

      db.query(createTasksTable, (err) => {
        if (err) {
          console.error("Error creating tasks table:", err);
        } else {
          console.log("✅ Tasks table ready");

          db.query(createSubtasksTable, (err) => {
            if (err) {
              console.error("Error creating subtasks table:", err);
              console.log("⚠️ Continuing without subtasks table");
            } else {
              console.log("✅ Subtasks table ready");
            }
          });
        }
      });
    }
  });
}

// ✅ Register
app.post("/register", (req, res) => {
  const { username, password } = req.body;
  console.log("📥 REGISTER - Received:", { username, password: password ? "***" : "missing" });

  if (!username || !password)
    return res.status(400).json({ success: false, message: "Missing fields" });

  const query = "INSERT INTO users (username, password) VALUES (?, ?)";
  db.query(query, [username, password], (err, result) => {
    if (err) {
      console.error("❌ REGISTER - DB Error:", err.message);
      if (err.code === "ER_DUP_ENTRY")
        return res.json({ success: false, message: "Username already exists" });
      return res.status(500).json({ success: false, message: "DB Error" });
    }
    console.log("✅ REGISTER - User created successfully, ID:", result.insertId);
    res.json({ success: true });
  });
});

// ✅ Login
app.post("/login", (req, res) => {
  const { username, password } = req.body;
  console.log("📥 LOGIN - Attempt for user:", username);

  const query = "SELECT * FROM users WHERE username = ? AND password = ?";
  db.query(query, [username, password], (err, results) => {
    if (err) {
      console.error("❌ LOGIN - DB Error:", err.message);
      return res.status(500).json({ success: false, message: "DB Error" });
    }

    if (results.length > 0) {
      const user = results[0];
      res.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          theme: user.theme,
        },
      });
    } else {
      console.log("❌ LOGIN - Invalid credentials for:", username);
      res.json({ success: false, message: "Invalid credentials" });
    }
  });
});

// ✅ Add Task
app.post("/add-task", (req, res) => {
  const { username, title, category, description, due_date, priority } = req.body;
  if (!username || !title)
    return res.status(400).json({ success: false, message: "Missing fields" });

  const getUserQuery = "SELECT id FROM users WHERE username = ?";
  db.query(getUserQuery, [username], (err, userResult) => {
    if (err)
      return res.status(500).json({ success: false, message: "DB error while finding user" });

    if (userResult.length === 0)
      return res.status(404).json({ success: false, message: "User not found" });

    const userId = userResult[0].id;
    const taskId = uuidv4();

    const insertQuery = `
      INSERT INTO tasks (id, user_id, title, description, category, due_date, priority)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    db.query(
      insertQuery,
      [taskId, userId, title, description || null, category || "important-urgent", due_date || null, priority || "medium"],
      (err2, result) => {
        if (err2)
          return res.status(500).json({ success: false, message: "DB insert error" });

        res.json({ success: true, message: "Task added successfully", taskId });
      }
    );
  });
});

// ✅ Fetch Tasks
app.get("/tasks/:username", (req, res) => {
  const { username } = req.params;
  const query = `
    SELECT t.* FROM tasks t
    JOIN users u ON t.user_id = u.id
    WHERE u.username = ?
    ORDER BY t.created_at DESC
  `;
  db.query(query, [username], (err, results) => {
    if (err) return res.status(500).json({ success: false, message: "DB Error" });

    const transformedTasks = results.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description,
      category: task.category,
      priority: task.priority,
      dueDate: task.due_date,
      completed: Boolean(task.completed),
      completedAt: task.completed_at,
      createdAt: task.created_at,
      notes: task.notes || "",
      subtasks: [],
      tags: [],
      timeSpent: task.time_spent || 0,
    }));

    res.json({ success: true, tasks: transformedTasks });
  });
});

// ✅ Toggle Complete
app.put("/tasks/:taskId/toggle", (req, res) => {
  const { taskId } = req.params;
  const { completed } = req.body;
  const query = `
    UPDATE tasks 
    SET completed = ?, completed_at = ?
    WHERE id = ?
  `;
  const completedAt = completed ? new Date() : null;
  db.query(query, [completed, completedAt, taskId], (err) => {
    if (err) return res.status(500).json({ success: false, message: "DB Error" });
    res.json({ success: true, message: "Task updated successfully" });
  });
});

// ✅ Delete Task
app.delete("/tasks/:taskId", (req, res) => {
  const { taskId } = req.params;
  db.query("DELETE FROM tasks WHERE id = ?", [taskId], (err) => {
    if (err) return res.status(500).json({ success: false, message: "DB Error" });
    res.json({ success: true, message: "Task deleted successfully" });
  });
});

// ✅ Debug route
app.get("/debug", (req, res) => {
  const usersQuery = "SELECT id, username, created_at FROM users";
  const tasksQuery = "SELECT id, user_id, title, completed, created_at FROM tasks";

  db.query(usersQuery, (err, users) => {
    if (err) return res.status(500).json({ error: "Failed to fetch users" });

    db.query(tasksQuery, (err, tasks) => {
      if (err) return res.status(500).json({ error: "Failed to fetch tasks" });
      res.json({
        users,
        tasks,
        summary: {
          totalUsers: users.length,
          totalTasks: tasks.length,
        },
      });
    });
  });
});

// ✅ Health check
app.get("/", (req, res) => {
  res.json({ message: "Todo API Server is running!" });
});

// ✅ Start server (use dynamic port for Render)
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
