from flask import Flask, request, jsonify, render_template, g
import sqlite3, os

app = Flask(__name__)
DB = os.path.join(os.path.dirname(__file__), 'data', 'entries.db')


def db():
    if 'db' not in g:
        g.db = sqlite3.connect(DB)
        g.db.row_factory = sqlite3.Row
        g.db.execute('PRAGMA foreign_keys = ON')
    return g.db


@app.teardown_appcontext
def close_db(e=None):
    conn = g.pop('db', None)
    if conn:
        conn.close()


def init_db():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    with sqlite3.connect(DB) as c:
        c.executescript('''
            PRAGMA foreign_keys = ON;
            CREATE TABLE IF NOT EXISTS categories (
                id       INTEGER PRIMARY KEY AUTOINCREMENT,
                name     TEXT NOT NULL,
                icon     TEXT DEFAULT '📋',
                color    TEXT DEFAULT '#4dd0e1',
                position INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS entries (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                category_id  INTEGER NOT NULL,
                title        TEXT NOT NULL,
                trigger_key  TEXT DEFAULT '',
                content      TEXT NOT NULL,
                comment      TEXT DEFAULT '',
                created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS settings (
                key   TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
        ''')
        if not c.execute("SELECT 1 FROM settings WHERE key='trigger'").fetchone():
            c.execute("INSERT INTO settings (key, value) VALUES ('trigger', '//')")
        if not c.execute('SELECT 1 FROM categories LIMIT 1').fetchone():
            c.executemany(
                'INSERT INTO categories (name, icon, color, position) VALUES (?,?,?,?)',
                [
                    ('Réponses rapides', '💬', '#4dd0e1', 0),
                    ('Méthodo',          '⚙️',  '#ff9800', 1),
                    ('Disk Full',        '💾',  '#ef5350', 2),
                ]
            )


@app.after_request
def cors(r):
    r.headers['Access-Control-Allow-Origin'] = '*'
    r.headers['Access-Control-Allow-Methods'] = 'GET,POST,PUT,DELETE,OPTIONS'
    r.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    return r


@app.route('/api/categories', methods=['GET'])
def list_cats():
    return jsonify([dict(r) for r in db().execute('SELECT * FROM categories ORDER BY position, id')])


@app.route('/api/categories', methods=['POST'])
def add_cat():
    d = request.json
    conn = db()
    pos = conn.execute('SELECT COALESCE(MAX(position)+1,0) FROM categories').fetchone()[0]
    conn.execute('INSERT INTO categories (name,icon,color,position) VALUES(?,?,?,?)',
                 (d['name'], d.get('icon', '📋'), d.get('color', '#4dd0e1'), pos))
    conn.commit()
    new_id = conn.execute('SELECT last_insert_rowid()').fetchone()[0]
    cat = dict(conn.execute('SELECT * FROM categories WHERE id=?', (new_id,)).fetchone())
    return jsonify(cat)


@app.route('/api/categories/<int:cid>', methods=['PUT'])
def upd_cat(cid):
    d = request.json
    conn = db()
    conn.execute('UPDATE categories SET name=?,icon=?,color=? WHERE id=?',
                 (d['name'], d.get('icon', '📋'), d.get('color', '#4dd0e1'), cid))
    conn.commit()
    return jsonify({'ok': True})


@app.route('/api/categories/<int:cid>', methods=['DELETE'])
def del_cat(cid):
    conn = db()
    conn.execute('DELETE FROM categories WHERE id=?', (cid,))
    conn.commit()
    return jsonify({'ok': True})


@app.route('/api/entries', methods=['GET'])
def list_entries():
    cid = request.args.get('category')
    conn = db()
    if cid:
        rows = conn.execute('SELECT * FROM entries WHERE category_id=? ORDER BY title', (cid,)).fetchall()
    else:
        rows = conn.execute('SELECT * FROM entries ORDER BY title').fetchall()
    return jsonify([dict(r) for r in rows])


@app.route('/api/entries', methods=['POST'])
def add_entry():
    d = request.json
    conn = db()
    conn.execute(
        'INSERT INTO entries (category_id,title,trigger_key,content,comment) VALUES(?,?,?,?,?)',
        (d['category_id'], d['title'], d.get('trigger_key', ''), d['content'], d.get('comment', ''))
    )
    conn.commit()
    new_id = conn.execute('SELECT last_insert_rowid()').fetchone()[0]
    entry = dict(conn.execute('SELECT * FROM entries WHERE id=?', (new_id,)).fetchone())
    return jsonify(entry)


@app.route('/api/entries/<int:eid>', methods=['PUT'])
def upd_entry(eid):
    d = request.json
    conn = db()
    conn.execute(
        'UPDATE entries SET category_id=?,title=?,trigger_key=?,content=?,comment=? WHERE id=?',
        (d['category_id'], d['title'], d.get('trigger_key', ''), d['content'], d.get('comment', ''), eid)
    )
    conn.commit()
    return jsonify({'ok': True})


@app.route('/api/entries/<int:eid>', methods=['DELETE'])
def del_entry(eid):
    conn = db()
    conn.execute('DELETE FROM entries WHERE id=?', (eid,))
    conn.commit()
    return jsonify({'ok': True})


@app.route('/api/search')
def search():
    q = request.args.get('q', '').lower().strip()
    if not q:
        return jsonify([])
    conn = db()
    rows = conn.execute('''
        SELECT e.*, c.name cat_name, c.color cat_color, c.icon cat_icon
        FROM entries e JOIN categories c ON e.category_id = c.id
        WHERE lower(e.trigger_key) LIKE ?
           OR lower(e.title) LIKE ?
           OR lower(e.content) LIKE ?
        ORDER BY
            CASE WHEN lower(e.trigger_key) = ?       THEN 0
                 WHEN lower(e.trigger_key) LIKE ?     THEN 1
                 WHEN lower(e.title) LIKE ?           THEN 2
                 ELSE 3 END,
            e.title
        LIMIT 8
    ''', (f'%{q}%', f'%{q}%', f'%{q}%', q, f'{q}%', f'{q}%')).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route('/api/settings', methods=['GET'])
def get_settings():
    rows = db().execute('SELECT key, value FROM settings').fetchall()
    return jsonify({r['key']: r['value'] for r in rows})


@app.route('/api/settings', methods=['PUT'])
def update_settings():
    d = request.json
    conn = db()
    for key, value in d.items():
        conn.execute('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', (key, value))
    conn.commit()
    return jsonify({'ok': True})


@app.route('/')
def index():
    return render_template('index.html')


if __name__ == '__main__':
    init_db()
    app.run(host='0.0.0.0', port=5588, debug=False)
