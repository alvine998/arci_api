import { randomUUID } from 'node:crypto';
import { cast, col, fn, Op, where as sqlWhere } from 'sequelize';
import { ActivityLog, registerBeforeClose, tx } from '../database/index.js';

const pendingWrites = new Set();

export async function flushActivityLogs() {
  while (pendingWrites.size > 0) {
    const batch = Array.from(pendingWrites);
    await Promise.allSettled(batch);
  }
}

registerBeforeClose(flushActivityLogs);

export function enqueueActivityLog(taskFn) {
  let promise;
  promise = Promise.resolve()
    .then(taskFn)
    .catch(error => {
      console.error('Failed to record activity log:', error);
    })
    .finally(() => {
      pendingWrites.delete(promise);
    });
  pendingWrites.add(promise);
  return promise;
}

function clampString(value, max) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return str.length > max ? str.slice(0, max) : str;
}

function normalizeDetails(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  return typeof value === 'object' ? value : null;
}

function activityLogFromRow(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    actorId: row.actorId ?? null,
    actorName: row.actorName ?? '',
    actorEmail: row.actorEmail ?? '',
    actorRole: row.actorRole ?? 'anonymous',
    actorType: row.actorType ?? 'anonymous',
    method: row.method,
    path: row.path,
    action: row.action,
    category: row.category,
    summary: row.summary,
    resourceType: row.resourceType ?? '',
    resourceId: row.resourceId ?? '',
    statusCode: Number(row.statusCode),
    outcome: row.outcome,
    durationMs: Number(row.durationMs ?? 0),
    ipAddress: row.ipAddress ?? '',
    userAgent: row.userAgent ?? '',
    details: normalizeDetails(row.details),
    createdAt: row.createdAt,
  };
}

export async function recordActivityLog(entry) {
  const row = await ActivityLog.create(
    {
      id: entry.id ?? randomUUID(),
      actorId: entry.actorId ?? null,
      actorName: clampString(entry.actorName, 120),
      actorEmail: clampString(entry.actorEmail, 254),
      actorRole: entry.actorRole ?? 'anonymous',
      actorType: entry.actorType ?? 'anonymous',
      method: clampString(entry.method || 'GET', 10).toUpperCase(),
      path: clampString(entry.path || '/api', 255),
      action: clampString(entry.action || 'api.request', 80),
      category: entry.category ?? 'other',
      summary: clampString(entry.summary || 'Permintaan API', 240),
      resourceType: clampString(entry.resourceType, 40),
      resourceId: clampString(entry.resourceId, 120),
      statusCode: Number.isFinite(Number(entry.statusCode))
        ? Math.trunc(Number(entry.statusCode))
        : 200,
      outcome: entry.outcome ?? 'success',
      durationMs: Number.isFinite(Number(entry.durationMs))
        ? Math.max(0, Math.round(Number(entry.durationMs)))
        : 0,
      ipAddress: clampString(entry.ipAddress, 64),
      userAgent: clampString(entry.userAgent, 300),
      details: normalizeDetails(entry.details),
      createdAt: entry.createdAt ?? new Date().toISOString(),
    },
    tx(),
  );
  return activityLogFromRow(row.get({ plain: true }));
}

function escapeLike(input) {
  return input.replace(/[\\%_]/g, '\\$&');
}

export async function listActivityLogs({
  actorType = 'all',
  category = 'all',
  method = 'all',
  outcome = 'all',
  search = '',
  from,
  to,
  page = 1,
  pageSize = 25,
} = {}) {
  await flushActivityLogs();

  const baseWhere = {};
  if (category && category !== 'all') baseWhere.category = category;
  if (method && method !== 'all') baseWhere.method = method;
  if (outcome && outcome !== 'all') baseWhere.outcome = outcome;

  if (from || to) {
    baseWhere.createdAt = {};
    if (from) baseWhere.createdAt[Op.gte] = new Date(from).toISOString();
    if (to) baseWhere.createdAt[Op.lte] = new Date(to).toISOString();
  }

  const trimmed = typeof search === 'string' ? search.trim() : '';
  if (trimmed) {
    const pattern = `%${escapeLike(trimmed)}%`;
    baseWhere[Op.or] = [
      { actorName: { [Op.like]: pattern } },
      { actorEmail: { [Op.like]: pattern } },
      { action: { [Op.like]: pattern } },
      { summary: { [Op.like]: pattern } },
      { path: { [Op.like]: pattern } },
      { resourceId: { [Op.like]: pattern } },
      { ipAddress: { [Op.like]: pattern } },
      sqlWhere(cast(col('details'), 'CHAR'), { [Op.like]: pattern }),
    ];
  }

  const where =
    actorType && actorType !== 'all' ? { ...baseWhere, actorType } : baseWhere;

  const last24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const safePage = Math.max(1, page);
  const safePageSize = Math.min(100, Math.max(1, pageSize));
  const offset = (safePage - 1) * safePageSize;

  const [result, actorCounts, outcomeStats, last24hCount] = await Promise.all([
    ActivityLog.findAndCountAll({
      where,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: safePageSize,
      offset,
      ...tx(),
      raw: true,
    }),
    ActivityLog.findAll({
      attributes: ['actorType', [fn('COUNT', col('id')), 'count']],
      where: baseWhere,
      group: ['actorType'],
      ...tx(),
      raw: true,
    }),
    ActivityLog.findAll({
      attributes: [
        'outcome',
        [fn('COUNT', col('id')), 'count'],
        [fn('AVG', col('durationMs')), 'avgDurationMs'],
      ],
      where,
      group: ['outcome'],
      ...tx(),
      raw: true,
    }),
    ActivityLog.count({
      where: {
        createdAt: { [Op.gte]: last24hIso },
      },
      ...tx(),
    }),
  ]);

  let adminCount = 0;
  let userCount = 0;
  let anonymousCount = 0;
  for (const row of actorCounts) {
    const count = Number(row.count ?? 0);
    if (row.actorType === 'admin') adminCount = count;
    else if (row.actorType === 'user') userCount = count;
    else if (row.actorType === 'anonymous') anonymousCount = count;
  }

  let successCount = 0;
  let clientErrorCount = 0;
  let serverErrorCount = 0;
  let weightedDurationSum = 0;
  let weightedDurationCount = 0;
  for (const row of outcomeStats) {
    const count = Number(row.count ?? 0);
    const avg = Number(row.avgDurationMs ?? 0);
    if (row.outcome === 'success') successCount = count;
    else if (row.outcome === 'client_error') clientErrorCount = count;
    else if (row.outcome === 'server_error') serverErrorCount = count;
    weightedDurationSum += avg * count;
    weightedDurationCount += count;
  }

  const total = Number(result.count ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));

  return {
    items: result.rows.map(activityLogFromRow),
    total,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
    summary: {
      totalAll: adminCount + userCount + anonymousCount,
      adminCount,
      userCount,
      anonymousCount,
      successCount,
      clientErrorCount,
      serverErrorCount,
      avgDurationMs:
        weightedDurationCount > 0
          ? Math.round(weightedDurationSum / weightedDurationCount)
          : 0,
      last24hCount: Number(last24hCount ?? 0),
    },
  };
}
