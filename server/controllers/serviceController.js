import mongoose from 'mongoose';
import CheckLog from '../models/CheckLog.js';
import Service, { SERVICE_STATUSES } from '../models/Service.js';
import { analyzeServiceIncident } from '../services/aiTriageService.js';
import { pingAllServices, pingSingleService } from '../services/healthCheckService.js';

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * GET /api/health
 * Reports server health, uptime, and MongoDB connection state.
 */
export function getHealth(_req, res) {
  const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const dbStatus = dbStates[mongoose.connection.readyState] || 'unknown';

  res.json({
    status: 'ok',
    database: dbStatus,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/services
 * Supports ?status= and ?search= query filters and attaches the latest 10 check latencies
 * per service via a single MongoDB aggregation (no N+1 queries).
 */
export async function getServices(req, res, next) {
  try {
    const filter = {};
    const { status, search } = req.query;

    if (typeof status === 'string' && status.trim() !== '' && status.trim().toLowerCase() !== 'all') {
      const normalized = status.trim().toLowerCase();
      if (!SERVICE_STATUSES.includes(normalized)) {
        throw createHttpError(
          400,
          `Invalid status filter. Allowed values: ${SERVICE_STATUSES.join(', ')}`
        );
      }
      filter.status = normalized;
    }

    if (typeof search === 'string' && search.trim() !== '') {
      const pattern = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ name: pattern }, { url: pattern }, { tags: pattern }];
    }

    const services = await Service.find(filter).sort({ updatedAt: -1 }).lean();
    const serviceIds = services.map((service) => service._id);

    const logGroups =
      serviceIds.length > 0
        ? await CheckLog.aggregate([
            { $match: { serviceId: { $in: serviceIds } } },
            { $sort: { checkedAt: -1 } },
            {
              $group: {
                _id: '$serviceId',
                logs: {
                  $push: {
                    latencyMs: '$latencyMs',
                    status: '$status',
                    statusCode: '$statusCode',
                    checkedAt: '$checkedAt',
                  },
                },
              },
            },
            {
              $project: {
                recentChecks: { $slice: ['$logs', 10] },
              },
            },
          ])
        : [];

    const checksByServiceId = new Map(
      logGroups.map((group) => [
        String(group._id),
        // Reverse so sparkline points render chronologically left -> right
        [...group.recentChecks].reverse(),
      ])
    );

    const enrichedServices = services.map((service) => {
      const recentChecks = checksByServiceId.get(String(service._id)) || [];
      return {
        ...service,
        recentLatencies: recentChecks.map((check) => check.latencyMs),
      };
    });

    res.json({ services: enrichedServices, count: enrichedServices.length });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/services/:id/logs
 * Returns a bounded set of the most recent checks for a service.
 */
export async function getServiceLogs(req, res, next) {
  try {
    const service = await Service.findById(req.params.id).select('_id').lean();
    if (!service) {
      throw createHttpError(404, 'Service not found');
    }

    const rawLimit = req.query.limit;
    const limit = rawLimit === undefined ? 20 : Number(rawLimit);
    if (
      typeof rawLimit === 'object' ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    ) {
      throw createHttpError(400, 'Limit must be an integer between 1 and 50');
    }

    const logs = await CheckLog.find({ serviceId: service._id })
      .sort({ checkedAt: -1 })
      .limit(limit)
      .lean();

    res.json({ logs });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/services/analytics
 * Computes fleet-wide counts, average latency, and uptime percentage using MongoDB aggregation.
 */
export async function getAnalytics(_req, res, next) {
  try {
    const [summary] = await Service.aggregate([
      {
        $group: {
          _id: null,
          totalServices: { $sum: 1 },
          operationalCount: {
            $sum: { $cond: [{ $eq: ['$status', 'operational'] }, 1, 0] },
          },
          degradedCount: {
            $sum: { $cond: [{ $eq: ['$status', 'degraded'] }, 1, 0] },
          },
          downCount: {
            $sum: { $cond: [{ $eq: ['$status', 'down'] }, 1, 0] },
          },
          avgLatencyMs: {
            $avg: '$lastLatencyMs',
          },
        },
      },
    ]);

    if (!summary) {
      return res.json({
        totalServices: 0,
        operationalCount: 0,
        degradedCount: 0,
        downCount: 0,
        avgLatencyMs: 0,
        overallUptimePercent: 100,
      });
    }

    const checkedCount =
      summary.operationalCount + summary.degradedCount + summary.downCount;

    const overallUptimePercent =
      checkedCount > 0
        ? Number(
            (
              ((summary.operationalCount + summary.degradedCount) / checkedCount) *
              100
            ).toFixed(1)
          )
        : 100;

    return res.json({
      totalServices: summary.totalServices,
      operationalCount: summary.operationalCount,
      degradedCount: summary.degradedCount,
      downCount: summary.downCount,
      avgLatencyMs:
        summary.avgLatencyMs !== null && summary.avgLatencyMs !== undefined
          ? Math.round(summary.avgLatencyMs)
          : 0,
      overallUptimePercent,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/services
 */
export async function createService(req, res, next) {
  try {
    const service = await Service.create(req.body);
    res.status(201).json({
      service: {
        ...service.toObject(),
        recentLatencies: [],
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/services/:id
 */
export async function updateService(req, res, next) {
  try {
    const service = await Service.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });

    if (!service) {
      throw createHttpError(404, 'Service not found');
    }

    res.json({ service });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/services/:id
 * Deletes the service and cascades removal to all associated CheckLog records.
 */
export async function deleteService(req, res, next) {
  try {
    const service = await Service.findByIdAndDelete(req.params.id);

    if (!service) {
      throw createHttpError(404, 'Service not found');
    }

    const cleanup = await CheckLog.deleteMany({ serviceId: service._id });

    res.json({
      message: 'Service deleted',
      id: service._id,
      deletedLogsCount: cleanup.deletedCount,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/services/:id/ping
 * Executes a live check against a single service and writes a CheckLog entry.
 */
export async function pingService(req, res, next) {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      throw createHttpError(404, 'Service not found');
    }

    const { service: updatedService, checkLog } = await pingSingleService(service);
    res.json({ service: updatedService, checkLog });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/services/ping-all
 * Runs concurrent live checks across all services using Promise.allSettled.
 */
export async function pingAll(_req, res, next) {
  try {
    const summary = await pingAllServices();
    res.json(summary);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/services/:id/ai-diagnose
 * Diagnoses a service using its recent 10 CheckLogs via Gemini AI (with rule-based fallback).
 */
export async function diagnoseService(req, res, next) {
  try {
    const service = await Service.findById(req.params.id).lean();
    if (!service) {
      throw createHttpError(404, 'Service not found');
    }

    const recentLogs = await CheckLog.find({ serviceId: service._id })
      .sort({ checkedAt: -1 })
      .limit(10)
      .lean();

    const triage = await analyzeServiceIncident(service, recentLogs);

    res.json({
      serviceId: service._id,
      serviceName: service.name,
      analyzedLogsCount: recentLogs.length,
      triage,
    });
  } catch (err) {
    next(err);
  }
}
