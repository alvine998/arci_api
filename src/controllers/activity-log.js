import { listActivityLogs } from '../models/activity-log.js';
import { activityLogQuery } from '../validators/activity-log.js';

export async function adminList(req, res) {
  const filters = activityLogQuery.parse(req.query);
  res.json(await listActivityLogs(filters));
}
