import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const triageResultSchema = z.object({
  severity: z.enum(['P1', 'P2', 'P3', 'Healthy']),
  likelyRootCause: z.string().min(1),
  recommendedActions: z.array(z.string().min(1)).length(3),
  statusUpdateSummary: z.string().min(1),
});

const TRIAGE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    severity: {
      type: 'string',
      enum: ['P1', 'P2', 'P3', 'Healthy'],
    },
    likelyRootCause: { type: 'string' },
    recommendedActions: {
      type: 'array',
      items: { type: 'string' },
      minItems: 3,
      maxItems: 3,
    },
    statusUpdateSummary: { type: 'string' },
  },
  required: ['severity', 'likelyRootCause', 'recommendedActions', 'statusUpdateSummary'],
  additionalProperties: false,
};

/**
 * Deterministic rule-based incident triage fallback when GEMINI_API_KEY
 * is not configured or the Gemini API request fails/times out.
 */
function buildFallbackTriage(service, recentLogs) {
  const latestLog = recentLogs[0] || null;
  const downLogs = recentLogs.filter((log) => log.status === 'down');
  const degradedLogs = recentLogs.filter((log) => log.status === 'degraded');
  const avgLatency =
    recentLogs.length > 0
      ? Math.round(recentLogs.reduce((sum, l) => sum + (l.latencyMs || 0), 0) / recentLogs.length)
      : service.lastLatencyMs;

  const statusCode = latestLog?.statusCode ?? service.lastStatusCode;
  const errorMessage = latestLog?.errorMessage || '';

  if (service.status === 'down' || downLogs.length >= 2) {
    const isServerError = statusCode !== null && statusCode >= 500;
    const isClientError = statusCode !== null && statusCode >= 400 && statusCode < 500;
    const isTimeout = errorMessage.toLowerCase().includes('timed out');

    let likelyRootCause = `Endpoint ${service.url} is failing health checks (${downLogs.length}/${Math.max(recentLogs.length, 1)} recent checks down).`;
    if (isServerError) {
      likelyRootCause = `Upstream returned HTTP ${statusCode} (server-side failure or overloaded backend dependencies) across recent probes.`;
    } else if (isClientError) {
      likelyRootCause = `Endpoint returned HTTP ${statusCode}, indicating authentication/routing mismatch or a missing expected status (${service.expectedStatusCode}).`;
    } else if (isTimeout) {
      likelyRootCause = `Connection timed out before receiving HTTP ${service.expectedStatusCode}, pointing to network saturation, stalled worker threads, or firewall drop.`;
    } else if (errorMessage) {
      likelyRootCause = `Probe failed with "${errorMessage}", indicating DNS, TLS, or socket reachability disruption.`;
    }

    return {
      severity: downLogs.length >= 2 || isServerError || statusCode === null ? 'P1' : 'P2',
      likelyRootCause,
      recommendedActions: [
        `Inspect application error logs and recent deployments for ${service.name} around the latest failed check.`,
        statusCode === null
          ? `Verify DNS resolution, TLS certificate validity, and inbound firewall/security-group rules for ${service.url}.`
          : `Validate upstream dependencies (database pool, downstream APIs) returning HTTP ${statusCode} and check expectedStatusCode=${service.expectedStatusCode}.`,
        `Confirm autoscaling/process health and re-run a live check once mitigation is applied.`,
      ],
      statusUpdateSummary: `[${service.name}] Investigating active outage (${statusCode ? `HTTP ${statusCode}` : 'unreachable'}). Engineering is diagnosing root cause and will post an update within 15 minutes.`,
      source: 'fallback',
      model: 'rule-based-fallback',
    };
  }

  if (service.status === 'degraded' || degradedLogs.length > 0) {
    return {
      severity: 'P3',
      likelyRootCause: `Endpoint is responding with expected HTTP ${service.expectedStatusCode}, but response latency (${service.lastLatencyMs ?? avgLatency ?? 'N/A'} ms) exceeded the ${service.latencyThresholdMs} ms threshold.`,
      recommendedActions: [
        `Profile slow database queries, N+1 calls, or external API hops contributing to ${avgLatency ?? service.lastLatencyMs} ms average latency.`,
        `Check CPU/memory utilization and connection pool saturation on hosts serving ${service.name}.`,
        `Evaluate caching or timeout tuning if latency remains above ${service.latencyThresholdMs} ms across consecutive checks.`,
      ],
      statusUpdateSummary: `[${service.name}] Experiencing elevated latency (avg ${avgLatency ?? service.lastLatencyMs ?? 'N/A'} ms vs ${service.latencyThresholdMs} ms SLA). Requests remain functional while we investigate performance.`,
      source: 'fallback',
      model: 'rule-based-fallback',
    };
  }

  if (service.status === 'operational') {
    return {
      severity: 'Healthy',
      likelyRootCause: `All recent checks for ${service.name} succeeded within the ${service.latencyThresholdMs} ms threshold (avg ${avgLatency ?? service.lastLatencyMs ?? 0} ms).`,
      recommendedActions: [
        `Maintain current monitoring cadence and verify alert thresholds remain aligned with traffic SLOs.`,
        `Review latency trend (${avgLatency ?? service.lastLatencyMs ?? 0} ms avg) during peak load windows.`,
        `Keep incident runbook notes up to date for on-call handoff.`,
      ],
      statusUpdateSummary: `[${service.name}] All systems operational (HTTP ${statusCode ?? service.expectedStatusCode}, ${service.lastLatencyMs ?? avgLatency ?? 0} ms). No active incident.`,
      source: 'fallback',
      model: 'rule-based-fallback',
    };
  }

  return {
    severity: 'P3',
    likelyRootCause: `${service.name} has not been checked yet or has insufficient check history to confirm availability.`,
    recommendedActions: [
      `Trigger an initial live health check ("Run Check") to establish baseline HTTP status and latency.`,
      `Verify expectedStatusCode (${service.expectedStatusCode}) and latencyThresholdMs (${service.latencyThresholdMs} ms) match endpoint behavior.`,
      `Add an incident note or tag to assign service ownership.`,
    ],
    statusUpdateSummary: `[${service.name}] Monitoring configured; awaiting initial health check baseline.`,
    source: 'fallback',
    model: 'rule-based-fallback',
  };
}

/**
 * Analyzes a Service and its last 10 CheckLogs using Gemini AI (@google/genai),
 * falling back cleanly to deterministic rule-based triage when unconfigured or on error.
 */
export async function analyzeServiceIncident(service, recentLogs = []) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';

  if (!apiKey) {
    return buildFallbackTriage(service, recentLogs);
  }

  const promptPayload = {
    service: {
      name: service.name,
      url: service.url,
      status: service.status,
      expectedStatusCode: service.expectedStatusCode,
      latencyThresholdMs: service.latencyThresholdMs,
      lastStatusCode: service.lastStatusCode,
      lastLatencyMs: service.lastLatencyMs,
      lastCheckedAt: service.lastCheckedAt,
      tags: service.tags,
      incidentNote: service.incidentNote,
    },
    recentCheckLogs: recentLogs.slice(0, 10).map((log) => ({
      checkedAt: log.checkedAt,
      status: log.status,
      statusCode: log.statusCode,
      latencyMs: log.latencyMs,
      errorMessage: log.errorMessage || null,
    })),
  };

  try {
    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model,
      contents: `Analyze this monitored API service and its recent check logs. Return strict JSON matching the schema.\n\n${JSON.stringify(promptPayload, null, 2)}`,
      config: {
        systemInstruction:
          'You are an SRE / DevOps incident copilot. Diagnose API uptime issues concisely from HTTP status codes, latency trends, and error messages. Provide exactly 3 actionable DevOps steps and a brief external status-page update.',
        responseMimeType: 'application/json',
        responseJsonSchema: TRIAGE_JSON_SCHEMA,
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Gemini returned empty response text');
    }

    const parsedJson = JSON.parse(rawText);
    const validated = triageResultSchema.parse(parsedJson);

    return {
      ...validated,
      source: 'gemini',
      model,
    };
  } catch (err) {
    console.warn(`[AI Triage Fallback] ${service.name}: ${err.message}`);
    return buildFallbackTriage(service, recentLogs);
  }
}
