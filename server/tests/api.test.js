import assert from 'node:assert/strict';

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:5000';

async function request(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}

async function runTests() {
  let createdId = null;

  try {
    console.log(`Running PulseWatch AI tests against ${BASE_URL}...`);

    // 1. GET /api/health
    const health = await request('/api/health');
    assert.equal(health.status, 200, 'Expected GET /api/health to return 200');
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.database, 'connected');
    console.log('✓ 1. GET /api/health');

    // 2. Zod validation rejection on invalid URL (400)
    const invalidRes = await request('/api/services', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Invalid Protocol Service',
        url: 'ftp://not-http.example.com',
      }),
    });
    assert.equal(invalidRes.status, 400, 'Expected Zod rejection to return 400');
    assert.ok(invalidRes.body.error, 'Expected error message');
    assert.ok(Array.isArray(invalidRes.body.details), 'Expected Zod field details');
    console.log('✓ 2. Zod validation rejects invalid URL (400)');

    // 3. Reject loopback URLs (400)
    const loopbackRes = await request('/api/services', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Loopback Service',
        url: 'http://127.0.0.1:5000',
      }),
    });
    assert.equal(loopbackRes.status, 400, 'Expected loopback URL to be rejected');
    assert.match(loopbackRes.body.error, /private, loopback, or metadata host/i);
    console.log('✓ 3. POST /api/services rejects loopback URL (400)');

    // 4. POST /api/services creation (201)
    const createRes = await request('/api/services', {
      method: 'POST',
      body: JSON.stringify({
        name: 'PulseWatch Self Probe',
        url: 'https://example.com',
        expectedStatusCode: 200,
        latencyThresholdMs: 1500,
        tags: ['core', 'api'],
        incidentNote: 'Automated test endpoint',
      }),
    });
    assert.equal(createRes.status, 201, 'Expected POST /api/services to return 201');
    assert.ok(createRes.body.service?._id, 'Expected created service _id');
    assert.equal(createRes.body.service.expectedStatusCode, 200);
    assert.deepEqual(createRes.body.service.tags, ['core', 'api']);
    createdId = createRes.body.service._id;
    console.log('✓ 4. POST /api/services creates service (201)');

    // 5. POST /api/services/:id/ping creating a CheckLog (200)
    const pingRes = await request(`/api/services/${createdId}/ping`, {
      method: 'POST',
    });
    assert.equal(pingRes.status, 200, 'Expected live ping to return 200');
    assert.equal(pingRes.body.checkLog?.statusCode, 200, 'Expected CheckLog statusCode 200');
    assert.equal(
      String(pingRes.body.checkLog?.serviceId),
      createdId,
      'Expected CheckLog to reference serviceId'
    );
    assert.ok(
      ['operational', 'degraded'].includes(pingRes.body.service?.status),
      'Expected operational or degraded status'
    );
    console.log(
      `✓ 5. POST /api/services/:id/ping created CheckLog (${pingRes.body.service.status}, ${pingRes.body.checkLog.latencyMs} ms)`
    );

    // 6. GET /api/services/:id/logs returns CheckLog entries (200)
    const logsRes = await request(`/api/services/${createdId}/logs`);
    assert.equal(logsRes.status, 200, 'Expected service logs to return 200');
    assert.ok(Array.isArray(logsRes.body.logs), 'Expected logs array');
    assert.ok(logsRes.body.logs.length >= 1, 'Expected recorded CheckLog entry');
    assert.equal(String(logsRes.body.logs[0].serviceId), createdId);
    assert.ok(logsRes.body.logs[0].checkedAt, 'Expected checkedAt timestamp');
    console.log('✓ 6. GET /api/services/:id/logs returns recorded CheckLogs (200)');

    // 7. GET /api/services/:id/logs returns 404 for a missing service
    const missingLogsRes = await request('/api/services/507f1f77bcf86cd799439011/logs');
    assert.equal(missingLogsRes.status, 404, 'Expected missing service logs to return 404');
    console.log('✓ 7. GET /api/services/:id/logs returns 404 for missing service');

    // 8. GET /api/services/analytics returning aggregated metrics (200)
    const analyticsRes = await request('/api/services/analytics');
    assert.equal(analyticsRes.status, 200, 'Expected GET /api/services/analytics to return 200');
    assert.equal(typeof analyticsRes.body.totalServices, 'number');
    assert.ok(analyticsRes.body.totalServices >= 1);
    assert.equal(typeof analyticsRes.body.operationalCount, 'number');
    assert.equal(typeof analyticsRes.body.degradedCount, 'number');
    assert.equal(typeof analyticsRes.body.downCount, 'number');
    assert.equal(typeof analyticsRes.body.avgLatencyMs, 'number');
    assert.equal(typeof analyticsRes.body.overallUptimePercent, 'number');
    console.log('✓ 8. GET /api/services/analytics returns aggregated metrics (200)');

    // 9. POST /api/services/:id/ai-diagnose returning structured JSON triage (200)
    const diagnoseRes = await request(`/api/services/${createdId}/ai-diagnose`, {
      method: 'POST',
    });
    assert.equal(diagnoseRes.status, 200, 'Expected AI diagnose to return 200');
    const triage = diagnoseRes.body.triage;
    assert.ok(triage, 'Expected triage object in response');
    assert.ok(
      ['P1', 'P2', 'P3', 'Healthy'].includes(triage.severity),
      `Unexpected severity: ${triage.severity}`
    );
    assert.equal(typeof triage.likelyRootCause, 'string');
    assert.ok(
      Array.isArray(triage.recommendedActions) && triage.recommendedActions.length === 3,
      'Expected 3 recommended DevOps steps'
    );
    assert.equal(typeof triage.statusUpdateSummary, 'string');
    assert.ok(['gemini', 'fallback'].includes(triage.source), 'Expected triage source');
    console.log(
      `✓ 9. POST /api/services/:id/ai-diagnose returned structured triage (${triage.severity}, source: ${triage.source})`
    );

    // 10. Invalid MongoDB ID handled by errorHandler (400)
    const castErrRes = await request('/api/services/invalid-mongo-id', {
      method: 'DELETE',
    });
    assert.equal(castErrRes.status, 400, 'Expected CastError to return 400');
    assert.ok(castErrRes.body.error);
    console.log('✓ 10. Invalid MongoDB ID returns 400 via errorHandler');

    // 11. DELETE /api/services/:id cascading cleanup (200)
    const deleteRes = await request(`/api/services/${createdId}`, {
      method: 'DELETE',
    });
    assert.equal(deleteRes.status, 200, 'Expected DELETE to return 200');
    assert.equal(deleteRes.body.id, createdId);
    assert.ok(
      deleteRes.body.deletedLogsCount >= 1,
      'Expected cascaded CheckLog cleanup count >= 1'
    );
    createdId = null;
    console.log(
      `✓ 11. DELETE /api/services/:id cascaded cleanup (${deleteRes.body.deletedLogsCount} CheckLog removed)`
    );

    console.log('\nAll 11 PulseWatch AI API tests passed.');
  } finally {
    if (createdId) {
      await request(`/api/services/${createdId}`, { method: 'DELETE' }).catch(() => {});
    }
  }
}

runTests().catch((err) => {
  console.error('\nAPI test failed:', err);
  process.exit(1);
});
