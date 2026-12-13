import mongoose from 'mongoose';

const checkLogSchema = new mongoose.Schema({
  serviceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Service',
    required: true,
    index: true,
  },
  statusCode: {
    type: Number,
    default: null,
  },
  latencyMs: {
    type: Number,
    required: true,
    min: 0,
  },
  status: {
    type: String,
    enum: ['operational', 'degraded', 'down'],
    required: true,
  },
  errorMessage: {
    type: String,
    trim: true,
    default: '',
  },
  checkedAt: {
    type: Date,
    default: Date.now,
  },
});

// Compound index optimized for retrieving the most recent checks per service
checkLogSchema.index({ serviceId: 1, checkedAt: -1 });

const CheckLog = mongoose.model('CheckLog', checkLogSchema);

export default CheckLog;
