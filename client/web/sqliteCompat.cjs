const { DatabaseSync } = require('node:sqlite');

function firstValue(row) {
  if (!row) return undefined;
  const values = Object.values(row);
  return values.length ? values[0] : undefined;
}

function normalizePragma(source) {
  const value = String(source || '').trim().replace(/^pragma\s+/i, '');
  if (!value) throw new TypeError('Expected a pragma string');
  return value;
}

class StatementCompat {
  constructor(statement) {
    this.statement = statement;
  }

  run(...args) { return this.statement.run(...args); }
  get(...args) { return this.statement.get(...args); }
  all(...args) { return this.statement.all(...args); }
  iterate(...args) { return this.statement.iterate(...args); }
  columns() { return this.statement.columns(); }

  bind() { return this; }
  pluck() { return this; }
  raw() { return this; }
  safeIntegers() { return this; }
}

class DatabaseCompat {
  constructor(filename = '', options = {}) {
    const location = filename || ':memory:';
    this.database = new DatabaseSync(location, {
      readOnly: Boolean(options.readonly),
      open: true,
    });
    this.open = true;
    this.inTransaction = false;
    this.transactionDepth = 0;
  }

  prepare(sql) {
    const statement = this.database.prepare(sql);
    if (typeof statement.setAllowBareNamedParameters === 'function') {
      statement.setAllowBareNamedParameters(true);
    }
    if (typeof statement.setAllowUnknownNamedParameters === 'function') {
      statement.setAllowUnknownNamedParameters(true);
    }
    return new StatementCompat(statement);
  }

  exec(sql) {
    this.database.exec(sql);
    return this;
  }

  pragma(source, options = {}) {
    const pragma = normalizePragma(source);
    const isAssignment = /^[\w"`[\].]+\s*=/.test(pragma);
    const sql = `PRAGMA ${pragma}`;
    if (isAssignment) {
      let rows = [];
      try {
        rows = this.database.prepare(sql).all();
      } catch {
        this.database.exec(sql);
      }
      return options.simple ? firstValue(rows[0]) : rows;
    }
    const rows = this.database.prepare(sql).all();
    return options.simple ? firstValue(rows[0]) : rows;
  }

  transaction(fn) {
    if (typeof fn !== 'function') throw new TypeError('Expected first argument to be a function');
    const wrap = (beginSql) => {
      const runTransaction = (...args) => {
        const nested = this.transactionDepth > 0;
        const startSql = nested ? 'SAVEPOINT yibiao_web_tx' : beginSql;
        const finishSql = nested ? 'RELEASE yibiao_web_tx' : 'COMMIT';
        const rollbackSql = nested ? 'ROLLBACK TO yibiao_web_tx' : 'ROLLBACK';

        this.database.exec(startSql);
        this.transactionDepth += 1;
        this.inTransaction = true;
        try {
          const result = fn(...args);
          if (result && typeof result.then === 'function') {
            throw new TypeError('Transaction function cannot return a promise');
          }
          this.database.exec(finishSql);
          return result;
        } catch (error) {
          this.database.exec(rollbackSql);
          if (nested) this.database.exec('RELEASE yibiao_web_tx');
          throw error;
        } finally {
          this.transactionDepth -= 1;
          this.inTransaction = this.transactionDepth > 0;
        }
      };
      Object.defineProperty(runTransaction, 'database', { value: this, enumerable: true });
      return runTransaction;
    };

    const runDefault = wrap('BEGIN');
    Object.defineProperties(runDefault, {
      default: { value: runDefault },
      deferred: { value: wrap('BEGIN DEFERRED') },
      immediate: { value: wrap('BEGIN IMMEDIATE') },
      exclusive: { value: wrap('BEGIN EXCLUSIVE') },
      database: { value: this, enumerable: true },
    });
    return runDefault;
  }

  close() {
    if (this.open) {
      this.database.close();
      this.open = false;
    }
  }

  backup() { throw new Error('Web 模式暂不支持数据库备份接口'); }
  serialize() { throw new Error('Web 模式暂不支持数据库序列化接口'); }
  function() { return this; }
  aggregate() { return this; }
  loadExtension() { throw new Error('Web 模式暂不支持 SQLite 扩展'); }
  defaultSafeIntegers() { return this; }
  unsafeMode() { return this; }
}

module.exports = DatabaseCompat;
