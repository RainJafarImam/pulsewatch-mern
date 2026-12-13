import CheckLog from '../models/CheckLog.js';
import Service from '../models/Service.js';

const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Performs a live HTTP GET check against a single service with a 5s timeout,
 * records a CheckLog entry, and updates the parent Service snapshot.
 */
export async function pingSingleService(service) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  const startedAt = performance.now();

  let status = 'down';
  let statusCode = null;
  let latencyMs = 0;
  let errorMessage = '';

  const expectedCode = service.expectedStatusCode ?? 200;
  const latencyThreshold = service.latencyThresholdMs ?? 1500;

  try {
    const response = await fetch(service.url, {
      method: 'GET',
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'PulseWatch-AI/1.0',
        Accept: 'application/json, text/plain, */*',
      },
    });

    latencyMs = Math.round(performance.now() - startedAt);
    statusCode = response.status;

    // Drain/cancel body to release the underlying socket immediately
    await response.body?.cancel();

    if (response.status === expectedCode) {
      status = latencyMs > latencyThreshold ? 'degraded' : 'operational';
      if (status === 'degraded') {
        errorMessage = `Latency ${latencyMs} ms exceeded threshold (${latencyThreshold} ms)`;
      }
    } else {
      status = 'down';
      errorMessage = `Expected HTTP ${expectedCode}, received ${response.status}`;
    }
  } catch (err) {
    latencyMs = Math.round(performance.now() - startedAt);
    statusCode = null;
    status = 'down';
    errorMessage =
      err.name === 'AbortError'
        ? `Request timed out after ${DEFAULT_TIMEOUT_MS} ms`
        : err.cause?.code || err.message || 'Network request failed';
  } finally {
    clearTimeout(timeoutId);
  }

  const checkedAt = new Date();

  const [checkLog] = await Promise.all([
    CheckLog.create({
      serviceId: service._id,
      statusCode,
      latencyMs,
      status,
      errorMessage,
      checkedAt,
    }),
    Service.findByIdAndUpdate(service._id, {
      status,
      lastStatusCode: statusCode,
      lastLatencyMs: latencyMs,
      lastCheckedAt: checkedAt,
    }),
  ]);

  const updatedService = await Service.findById(service._id).lean();
  return { service: updatedService, checkLog };
}

/**
 * Runs concurrent health checks across all monitored services using Promise.allSettled
 * so one slow or failing service never blocks the rest of the batch.
 */
export async function pingAllServices() {
  const services = await Service.find().sort({ updatedAt: -1 });
  const settled = await Promise.allSettled(
    services.map((service) => pingSingleService(service))
  );

  const results = [];
  let succeeded = 0;
  let failed = 0;

  settled.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') {
      succeeded += 1;
      results.push(outcome.value.service);
    } else {
      failed += 1;
      results.push({
        _id: services[index]._id,
        name: services[index].name,
        error: outcome.reason?.message || 'Check failed',
      });
    }
  });

  return {
    total: services.length,
    succeeded,
    failed,
    results,
  };
}
