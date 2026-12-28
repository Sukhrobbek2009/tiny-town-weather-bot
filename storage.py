"""Saves one choice for each person in a small SQLite file."""

import sqlite3


class Storage:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        # user_id is the primary key, so each person can have only one row.
        # done_day is the last day (in the city) that needs no more morning message.
        with self.db:
            self.db.execute("""
                CREATE TABLE IF NOT EXISTS choices (
                    user_id INTEGER PRIMARY KEY,
                    city TEXT NOT NULL,
                    time TEXT NOT NULL,
                    active INTEGER NOT NULL,
                    done_day TEXT
                )""")

    def get(self, user_id):
        return self.db.execute("SELECT * FROM choices WHERE user_id = ?", (user_id,)).fetchone()

    def active(self):
        return self.db.execute("SELECT * FROM choices WHERE active = 1").fetchall()

    def save(self, user_id, city, time, done_day):
        with self.db:
            self.db.execute("""
                INSERT INTO choices (user_id, city, time, active, done_day) VALUES (?, ?, ?, 1, ?)
                ON CONFLICT (user_id) DO UPDATE SET
                    city = excluded.city, time = excluded.time, active = 1, done_day = excluded.done_day
                """, (user_id, city, time, done_day))

    def stop(self, user_id):
        """Return True if messages were on."""
        with self.db:
            return self.db.execute(
                "UPDATE choices SET active = 0 WHERE user_id = ? AND active = 1", (user_id,)).rowcount > 0

    def mark_done(self, row, day):
        """Only if the person has not changed the choice in the meantime."""
        with self.db:
            self.db.execute(
                "UPDATE choices SET done_day = ? WHERE user_id = ? AND city = ? AND time = ?",
                (day, row["user_id"], row["city"], row["time"]))

    def close(self):
        self.db.close()
