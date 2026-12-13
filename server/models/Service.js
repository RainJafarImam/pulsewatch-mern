import mongoose from 'mongoose';

export const SERVICE_STATUSES = ['operational', 'degraded', 'down', 'unknown'];

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      maxlength: [80, 'Service name cannot exceed 80 characters'],
    },
    url: {
      type: String,
      required: [true, 'Service URL is required'],
      trim: true,
      validate: {
        validator: isValidHttpUrl,
        message: 'URL must be a valid http:// or https:// address',
      },
    },
    expectedStatusCode: {
      type: Number,
      default: 200,
      min: [100, 'Expected status code must be >= 100'],
      max: [599, 'Expected status code must be <= 599'],
    },
    latencyThresholdMs: {
      type: Number,
      default: 1500,
      min: [50, 'Latency threshold must be >= 50 ms'],
      max: [30000, 'Latency threshold must be <= 30000 ms'],
    },
    status: {
      type: String,
      enum: {
        values: SERVICE_STATUSES,
        message: `Status must be one of: ${SERVICE_STATUSES.join(', ')}`,
      },
      default: 'unknown',
    },
    tags: {
      type: [String],
      default: [],
    },
    lastStatusCode: {
      type: Number,
      default: null,
    },
    lastLatencyMs: {
      type: Number,
      default: null,
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    incidentNote: {
      type: String,
      trim: true,
      maxlength: [500, 'Incident note cannot exceed 500 characters'],
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for filtered status lists sorted by recent updates
serviceSchema.index({ status: 1, updatedAt: -1 });

const Service = mongoose.model('Service', serviceSchema);

export default Service;
