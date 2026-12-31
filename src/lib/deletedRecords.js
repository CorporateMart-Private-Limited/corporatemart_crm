const crypto = require('crypto');
const prisma = require('./prisma');

let ensurePromise = null;

async function ensureDeletedRecordsTable() {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "deleted_records" (
          "id" TEXT PRIMARY KEY,
          "recordType" TEXT NOT NULL,
          "originalId" TEXT NOT NULL,
          "recordCode" TEXT,
          "title" TEXT,
          "deletedById" TEXT,
          "deletedByName" TEXT,
          "deletedByEmail" TEXT,
          "deletedByRole" TEXT,
          "deletedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "snapshot" JSONB NOT NULL
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_deleted_records_type_date"
        ON "deleted_records" ("recordType", "deletedAt" DESC);
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

/**
 * Archive a full JSON snapshot of a deleted deal or lead into deleted_records.
 */
async function archiveDeletedRecord({
  recordType,
  originalId,
  recordCode = null,
  title = null,
  deletedByUser = null,
  snapshot = {},
}) {
  await ensureDeletedRecordsTable();

  const id = crypto.randomUUID();
  const safeJson = JSON.stringify(snapshot, (_, value) =>
    typeof value === 'bigint' ? value.toString() : value
  );

  await prisma.$executeRawUnsafe(
    `
      INSERT INTO "deleted_records" (
        "id",
        "recordType",
        "originalId",
        "recordCode",
        "title",
        "deletedById",
        "deletedByName",
        "deletedByEmail",
        "deletedByRole",
        "deletedAt",
        "snapshot"
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), $10::jsonb)
    `,
    id,
    String(recordType).toUpperCase(),
    String(originalId),
    recordCode ? String(recordCode) : null,
    title ? String(title) : null,
    deletedByUser?.id || null,
    deletedByUser?.fullName || null,
    deletedByUser?.email || null,
    deletedByUser?.role || null,
    safeJson
  );

  return id;
}

async function listDeletedRecords({ type = 'ALL', search = '' } = {}) {
  await ensureDeletedRecordsTable();

  const params = [];
  const clauses = [];

  const normalizedType = String(type || 'ALL').toUpperCase();
  if (normalizedType === 'DEAL' || normalizedType === 'LEAD') {
    params.push(normalizedType);
    clauses.push(`"recordType" = $${params.length}`);
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    params.push(`%${trimmedSearch}%`);
    const idx = params.length;
    clauses.push(`(
      COALESCE("recordCode", '') ILIKE $${idx}
      OR COALESCE("title", '') ILIKE $${idx}
      OR COALESCE("deletedByName", '') ILIKE $${idx}
      OR COALESCE("deletedByEmail", '') ILIKE $${idx}
      OR "snapshot"::text ILIKE $${idx}
    )`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await prisma.$queryRawUnsafe(
    `
      SELECT
        "id",
        "recordType",
        "originalId",
        "recordCode",
        "title",
        "deletedById",
        "deletedByName",
        "deletedByEmail",
        "deletedByRole",
        "deletedAt",
        "snapshot"
      FROM "deleted_records"
      ${whereSql}
      ORDER BY "deletedAt" DESC
    `,
    ...params
  );

  const countsRows = await prisma.$queryRawUnsafe(`
    SELECT "recordType", COUNT(*)::int AS "count"
    FROM "deleted_records"
    GROUP BY "recordType"
  `);

  const counts = { total: 0, deals: 0, leads: 0 };
  for (const r of countsRows || []) {
    const c = Number(r.count || 0);
    counts.total += c;
    if (r.recordType === 'DEAL') counts.deals = c;
    if (r.recordType === 'LEAD') counts.leads = c;
  }

  return { records: rows || [], counts };
}

module.exports = {
  ensureDeletedRecordsTable,
  archiveDeletedRecord,
  listDeletedRecords,
};
