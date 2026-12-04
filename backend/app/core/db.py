import os
import re
from collections.abc import Mapping
import pymssql

class MSSQLRow(Mapping):
    """Provides dictionary-like and integer-indexed access matching sqlite3.Row."""
    def __init__(self, cols, values):
        self._cols = [c.lower() for c in cols]
        self._values = list(values)
        self._map = {c: v for c, v in zip(self._cols, self._values)}

    def __getitem__(self, key):
        if isinstance(key, int):
            return self._values[key]
        return self._map.get(str(key).lower())

    def __iter__(self):
        return iter(self._cols)

    def __len__(self):
        return len(self._cols)

    def keys(self):
        return self._cols

    def get(self, key, default=None):
        return self._map.get(str(key).lower(), default)

    def __repr__(self):
        return str(self._map)


class MSSQLCursorWrapper:
    def __init__(self, raw_cursor):
        self._cur = raw_cursor
        self.lastrowid = None

    def __iter__(self):
        while True:
            row = self.fetchone()
            if row is None:
                break
            yield row

    def _adapt_sql(self, sql: str, params=None):
        s = sql
        adapted_params = list(params) if params is not None else None

        # 1. Map Table Names to react_ prefix
        table_names = [
            'customers', 'followups', 'users', 'imports', 'call_outcomes',
            'whatsapp_templates', 'sessions', 'system_settings',
            'import_skipped', 'pending_imports', 'schema_migrations'
        ]
        for t in table_names:
            s = re.sub(rf'\b{t}\b', f'react_{t}', s, flags=re.IGNORECASE)

        # 2. Translate SQLite date functions to T-SQL
        s = re.sub(r"datetime\('now',\s*'-7 days'\)", "CONVERT(NVARCHAR(50), DATEADD(day, -7, GETDATE()), 120)", s, flags=re.IGNORECASE)
        s = re.sub(r"datetime\('now'\)", "CONVERT(NVARCHAR(50), GETDATE(), 120)", s, flags=re.IGNORECASE)

        # 3. Handle LIMIT and OFFSET (using (?!\S) instead of \b so that '?' placeholders match properly)
        limit_offset = re.search(r'\bLIMIT\s+(\d+|\?)\s+OFFSET\s+(\d+|\?)(?!\S)', s, flags=re.IGNORECASE)
        if limit_offset:
            lim, off = limit_offset.group(1), limit_offset.group(2)
            # If both are placeholders, swap last 2 params because SQLite expects (limit, offset)
            # while MSSQL expects OFFSET <off> ROWS FETCH NEXT <lim> ROWS ONLY.
            if lim == '?' and off == '?' and adapted_params and len(adapted_params) >= 2:
                adapted_params[-2], adapted_params[-1] = adapted_params[-1], adapted_params[-2]

            has_order_by = bool(re.search(r'\bORDER\s+BY\b', s, flags=re.IGNORECASE))
            if not has_order_by:
                replacement = f'ORDER BY (SELECT NULL) OFFSET {off} ROWS FETCH NEXT {lim} ROWS ONLY'
            else:
                replacement = f'OFFSET {off} ROWS FETCH NEXT {lim} ROWS ONLY'
            s = re.sub(r'\bLIMIT\s+(?:\d+|\?)\s+OFFSET\s+(?:\d+|\?)(?!\S)', replacement, s, flags=re.IGNORECASE)
        else:
            limit_only = re.search(r'\bLIMIT\s+(\d+|\?)(?!\S)', s, flags=re.IGNORECASE)
            if limit_only:
                lim = limit_only.group(1)
                has_order_by = bool(re.search(r'\bORDER\s+BY\b', s, flags=re.IGNORECASE))
                is_distinct = bool(re.search(r'^\s*SELECT\s+DISTINCT\b', s, flags=re.IGNORECASE))
                if has_order_by:
                    s = re.sub(r'\bLIMIT\s+(?:\d+|\?)(?!\S)', f'OFFSET 0 ROWS FETCH NEXT {lim} ROWS ONLY', s, flags=re.IGNORECASE)
                elif is_distinct and lim != '?':
                    s = re.sub(r'^\s*SELECT\s+DISTINCT\b', f'SELECT DISTINCT TOP {lim}', s, flags=re.IGNORECASE)
                    s = re.sub(r'\bLIMIT\s+\d+(?!\S)', '', s, flags=re.IGNORECASE)
                else:
                    s = re.sub(r'\bLIMIT\s+(?:\d+|\?)(?!\S)', f'ORDER BY (SELECT NULL) OFFSET 0 ROWS FETCH NEXT {lim} ROWS ONLY', s, flags=re.IGNORECASE)

        # 4. Handle INSERT OR IGNORE
        if 'INSERT OR IGNORE' in s.upper():
            s = re.sub(r'INSERT\s+OR\s+IGNORE\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)',
                       r'IF NOT EXISTS (SELECT 1 FROM \1 WHERE \2=\3) INSERT INTO \1 (\2) VALUES (\3)', s, flags=re.IGNORECASE)

        # 5. Handle INSERT OR REPLACE
        if 'INSERT OR REPLACE' in s.upper():
            s = s.replace('INSERT OR REPLACE', 'INSERT')

        # 6. Placeholders: ? -> %s for pymssql
        s = s.replace('?', '%s')
        return s, adapted_params

    def execute(self, sql, params=None):
        adapted, adapted_params = self._adapt_sql(sql, params)
        if adapted_params is not None:
            self._cur.execute(adapted, tuple(adapted_params))
        else:
            self._cur.execute(adapted)

        if adapted.strip().upper().startswith('INSERT'):
            try:
                self._cur.execute("SELECT SCOPE_IDENTITY()")
                row = self._cur.fetchone()
                if row and row[0] is not None:
                    self.lastrowid = int(row[0])
            except Exception:
                pass
        return self

    def executescript(self, script: str):
        for stmt in script.split(';'):
            stmt = stmt.strip()
            if stmt:
                self.execute(stmt)
        return self

    def executemany(self, sql, seq_of_parameters):
        adapted, _ = self._adapt_sql(sql)
        self._cur.executemany(adapted, seq_of_parameters)
        return self

    def fetchone(self):
        row = self._cur.fetchone()
        if row is None:
            return None
        cols = [desc[0] for desc in self._cur.description]
        return MSSQLRow(cols, row)

    def fetchall(self):
        rows = self._cur.fetchall()
        if not rows:
            return []
        cols = [desc[0] for desc in self._cur.description]
        return [MSSQLRow(cols, r) for r in rows]

    def close(self):
        try:
            self._cur.close()
        except Exception:
            pass


class MSSQLConnectionWrapper:
    def __init__(self, raw_conn):
        self._conn = raw_conn
        self._active_cur = None

    def cursor(self):
        if self._active_cur:
            try:
                self._active_cur.close()
            except Exception:
                pass
        self._active_cur = MSSQLCursorWrapper(self._conn.cursor())
        return self._active_cur

    def execute(self, sql, params=None):
        cur = self.cursor()
        return cur.execute(sql, params)

    def commit(self):
        try:
            self._conn.commit()
        except Exception:
            pass

    def rollback(self):
        try:
            self._conn.rollback()
        except Exception:
            pass

    def close(self):
        if self._active_cur:
            try:
                self._active_cur.close()
            except Exception:
                pass
            self._active_cur = None
        try:
            self._conn.close()
        except Exception:
            pass


def get_mssql_connection(host, user, password, database, port=1433, timeout=60, login_timeout=30):
    raw = pymssql.connect(
        server=host,
        user=user,
        password=password,
        database=database,
        port=int(port),
        timeout=int(timeout),
        login_timeout=int(login_timeout),
        autocommit=True
    )
    return MSSQLConnectionWrapper(raw)
