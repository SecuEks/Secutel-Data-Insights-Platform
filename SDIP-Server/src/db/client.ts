import 'dotenv/config'
import { AsyncLocalStorage } from 'node:async_hooks'
import { Pool, types, type PoolClient } from 'pg'

type Bindings = Record<string, unknown> | unknown[]
type QueryRow = Record<string, unknown>
type RunResult = { changes: number }

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('DATABASE_URL must be configured before starting the SDIP server.')
}

types.setTypeParser(20, (value) => Number(value))

const pool = new Pool({
  connectionString,
  max: Number(process.env.PG_POOL_MAX ?? 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
})
const transactionClient = new AsyncLocalStorage<PoolClient>()

function isBindings(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function compileQuery(sql: string, args: unknown[]): { text: string; values: unknown[] } {
  const named = args.length === 1 && isBindings(args[0]) ? args[0] : null
  const positional =
    args.length === 1 && Array.isArray(args[0])
      ? args[0]
      : args
  const values: unknown[] = []
  const namedIndexes = new Map<string, number>()
  let text = ''
  let index = 0
  let quote: "'" | '"' | null = null
  let lineComment = false
  let blockComment = false

  while (index < sql.length) {
    const current = sql[index]
    const next = sql[index + 1]

    if (lineComment) {
      text += current
      if (current === '\n') lineComment = false
      index++
      continue
    }

    if (blockComment) {
      text += current
      if (current === '*' && next === '/') {
        text += next
        index += 2
        blockComment = false
      } else {
        index++
      }
      continue
    }

    if (quote) {
      text += current
      if (current === quote) {
        if (next === quote) {
          text += next
          index += 2
          continue
        }
        quote = null
      } else if (current === '\\' && next !== undefined) {
        text += next
        index += 2
        continue
      }
      index++
      continue
    }

    if (current === '-' && next === '-') {
      text += '--'
      index += 2
      lineComment = true
      continue
    }
    if (current === '/' && next === '*') {
      text += '/*'
      index += 2
      blockComment = true
      continue
    }
    if (current === "'" || current === '"') {
      quote = current
      text += current
      index++
      continue
    }
    if (named && current === '@' && /[A-Za-z_]/.test(next ?? '')) {
      let end = index + 2
      while (/[A-Za-z0-9_]/.test(sql[end] ?? '')) end++
      const name = sql.slice(index + 1, end)
      let parameterIndex = namedIndexes.get(name)
      if (parameterIndex === undefined) {
        if (!Object.prototype.hasOwnProperty.call(named, name)) {
          throw new Error(`Missing database binding: ${name}`)
        }
        values.push(named[name])
        parameterIndex = values.length
        namedIndexes.set(name, parameterIndex)
      }
      text += `$${parameterIndex}`
      index = end
      continue
    }
    if (!named && current === '?') {
      values.push(positional[values.length])
      text += `$${values.length}`
      index++
      continue
    }

    text += current
    index++
  }

  return { text, values }
}

async function execute(sql: string, args: unknown[]) {
  const { text, values } = compileQuery(sql, args)
  const client = transactionClient.getStore() ?? pool
  return client.query<QueryRow>(text, values)
}

function runTransaction<TArgs extends unknown[], TResult>(
  callback: (...args: TArgs) => Promise<TResult> | TResult,
): (...args: TArgs) => Promise<TResult> {
  return async (...args) => {
    const existingClient = transactionClient.getStore()
    if (existingClient) return callback(...args)

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await transactionClient.run(client, () => callback(...args))
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }
}

export const db = {
  prepare(sql: string) {
    return {
      async all<T = QueryRow>(...args: unknown[]): Promise<T[]> {
        const result = await execute(sql, args)
        return result.rows as T[]
      },
      async get<T = QueryRow>(...args: unknown[]): Promise<T | undefined> {
        const result = await execute(sql, args)
        return result.rows[0] as T | undefined
      },
      async run(...args: unknown[]): Promise<RunResult> {
        const result = await execute(sql, args)
        return { changes: result.rowCount ?? 0 }
      },
    }
  },
  async exec(sql: string): Promise<void> {
    const client = transactionClient.getStore() ?? pool
    await client.query(sql)
  },
  transaction: runTransaction,
  async query<T = QueryRow>(sql: string, values: unknown[] = []): Promise<T[]> {
    const result = await execute(sql, values)
    return result.rows as T[]
  },
  async close(): Promise<void> {
    await pool.end()
  },
}

export async function closeDatabase(): Promise<void> {
  await db.close()
}

export async function verifyDatabaseConnection(): Promise<void> {
  await pool.query('SELECT 1')
}
