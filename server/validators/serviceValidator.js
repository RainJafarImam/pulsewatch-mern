import { z } from 'zod';

function isBlockedHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  const ipv4 = host.split('.').map(Number);

  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    (ipv4.length === 4 &&
      ipv4.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) &&
      ((ipv4[0] === 127) || ipv4[0] === 10 || (ipv4[0] === 192 && ipv4[1] === 168)))
  );
}

const httpUrlSchema = z
  .string({ required_error: 'Service URL is required' })
  .trim()
  .url('URL must be a valid http:// or https:// address')
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL must use http:// or https:// protocol')
  .refine((value) => {
    try {
      return !isBlockedHost(new URL(value).hostname);
    } catch {
      return false;
    }
  }, 'Service URL cannot target a private, loopback, or metadata host');

const tagsSchema = z
  .array(z.string().trim().min(1, 'Tag cannot be empty').max(30, 'Tag max length is 30'))
  .max(10, 'Maximum of 10 tags allowed')
  .transform((items) => [...new Set(items)]);

const baseServiceFields = {
  name: z
    .string({ required_error: 'Service name is required' })
    .trim()
    .min(1, 'Service name is required')
    .max(80, 'Service name cannot exceed 80 characters'),
  url: httpUrlSchema,
  expectedStatusCode: z.coerce
    .number()
    .int('Expected status code must be an integer')
    .min(100, 'Expected status code must be between 100 and 599')
    .max(599, 'Expected status code must be between 100 and 599'),
  latencyThresholdMs: z.coerce
    .number()
    .int('Latency threshold must be an integer')
    .min(50, 'Latency threshold must be at least 50 ms')
    .max(30000, 'Latency threshold cannot exceed 30000 ms'),
  tags: tagsSchema,
  status: z.enum(['operational', 'degraded', 'down', 'unknown']),
  incidentNote: z
    .string()
    .trim()
    .max(500, 'Incident note cannot exceed 500 characters'),
};

export const createServiceSchema = z.object({
  name: baseServiceFields.name,
  url: baseServiceFields.url,
  expectedStatusCode: baseServiceFields.expectedStatusCode.optional().default(200),
  latencyThresholdMs: baseServiceFields.latencyThresholdMs.optional().default(1500),
  tags: baseServiceFields.tags.optional().default([]),
  status: baseServiceFields.status.optional(),
  incidentNote: baseServiceFields.incidentNote.optional(),
});

export const updateServiceSchema = z
  .object({
    name: baseServiceFields.name.optional(),
    url: baseServiceFields.url.optional(),
    expectedStatusCode: baseServiceFields.expectedStatusCode.optional(),
    latencyThresholdMs: baseServiceFields.latencyThresholdMs.optional(),
    tags: baseServiceFields.tags.optional(),
    status: baseServiceFields.status.optional(),
    incidentNote: baseServiceFields.incidentNote.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one valid field to update',
  });
