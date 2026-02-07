/**
 * @file realtimeHandlers.js
 * @description Handlers for real-time monitoring, sensor data, and streaming operations
 * 
 * This module manages command handlers for:
 * - Real-time sensor data streaming and collection
 * - Monitoring start/stop control
 * - Sensor data parsing and interpretation
 * - Data stream buffering and rate limiting
 */

const { COMMANDS } = require('../constants/commands');
const { RESPONSE_CODES } = require('../constants/statuses');

/**
 * Realtime Handlers - Manages real-time monitoring command handling
 * @class
 */
class RealtimeHandlers {
  /**
   * Create a new RealtimeHandlers instance
   * @param {Object} options - Handler configuration
   * @param {Function} options.sendCommand - Function to send command to device
   * @param {Function} options.onError - Error callback
   * @param {Function} options.onDataReceived - Callback for received sensor data
   * @param {Function} options.onStreamStarted - Callback for stream started event
   * @param {Function} options.onStreamStopped - Callback for stream stopped event
   */
  constructor(options = {}) {
    this.sendCommand = options.sendCommand || null;
    this.onError = options.onError || (() => {});
    this.onDataReceived = options.onDataReceived || (() => {});
    this.onStreamStarted = options.onStreamStarted || (() => {});
    this.onStreamStopped = options.onStreamStopped || (() => {});
    this.handlers = {};
    this.activeStreams = new Map();
    this.dataBuffers = new Map();
    this.registerHandlers();
  }

  /**
   * Register all realtime-specific command handlers
   * @private
   */
  registerHandlers() {
    this.handlers[COMMANDS.START_MONITORING] = this.handleStartMonitoring.bind(this);
    this.handlers[COMMANDS.STOP_MONITORING] = this.handleStopMonitoring.bind(this);
    this.handlers[COMMANDS.GET_SENSOR_DATA] = this.handleGetSensorData.bind(this);
    this.handlers[COMMANDS.STREAM_DATA] = this.handleStreamData.bind(this);
  }

  /**
   * Get the handler for a specific command
   * @param {number} commandId - The command ID
   * @returns {Function|null} The handler function, or null if not found
   */
  getHandler(commandId) {
    return this.handlers[commandId] || null;
  }

  /**
   * Check if a handler is registered for a command
   * @param {number} commandId - The command ID
   * @returns {boolean} True if handler exists
   */
  hasHandler(commandId) {
    return commandId in this.handlers;
  }

  /**
   * Handle START_MONITORING command response
   * Confirms monitoring session has been started on the device
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Monitoring start result
   */
  handleStartMonitoring(message) {
    if (!message || !message.body) {
      throw new Error('Invalid start monitoring response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][StreamId(4B)][SamplingRate(2B)][SensorCount(1B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Start monitoring failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const streamId = this.read32BE(body, offset);
    offset += 4;

    const samplingRate = (body[offset] << 8) | body[offset + 1];
    offset += 2;

    const sensorCount = body[offset];

    // Initialize stream tracking
    this.activeStreams.set(streamId, {
      startedAt: Date.now(),
      samplingRate: samplingRate,
      sensorCount: sensorCount,
      dataPoints: 0,
    });

    this.dataBuffers.set(streamId, []);

    this.onStreamStarted({ streamId, samplingRate, sensorCount });

    return {
      status,
      streamId: streamId,
      samplingRate: samplingRate, // Hz
      sensorCount: sensorCount,
      success: true,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle STOP_MONITORING command response
   * Confirms monitoring session has been stopped
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Monitoring stop result
   */
  handleStopMonitoring(message) {
    if (!message || !message.body) {
      throw new Error('Invalid stop monitoring response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][StreamId(4B)][DataPoints(4B)][Duration(4B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Stop monitoring failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const streamId = this.read32BE(body, offset);
    offset += 4;

    const dataPoints = this.read32BE(body, offset);
    offset += 4;

    const duration = this.read32BE(body, offset);

    // Cleanup stream tracking
    const streamInfo = this.activeStreams.get(streamId);
    const buffer = this.dataBuffers.get(streamId) || [];

    this.activeStreams.delete(streamId);
    this.dataBuffers.delete(streamId);

    this.onStreamStopped({ streamId, dataPoints, duration });

    return {
      status,
      streamId: streamId,
      dataPoints: dataPoints,
      duration: duration, // seconds
      buffer: buffer,
      success: true,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_SENSOR_DATA command response
   * Retrieves current sensor data snapshot
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed sensor data
   */
  handleGetSensorData(message) {
    if (!message || !message.body) {
      throw new Error('Invalid sensor data response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][Timestamp(4B)][SensorCount(1B)][(SensorId(1B)][SensorType(1B)][Value(4B)]...)
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Get sensor data failed with status: 0x${status.toString(16)}`);
      return { status, error: true, sensors: [] };
    }

    const timestamp = this.read32BE(body, offset);
    offset += 4;

    const sensorCount = body[offset++];
    const sensors = [];

    for (let i = 0; i < sensorCount; i++) {
      const sensorId = body[offset++];
      const sensorType = body[offset++];
      const value = this.readFloat32BE(body, offset);
      offset += 4;

      const typeMap = {
        0x00: 'temperature',
        0x01: 'humidity',
        0x02: 'pressure',
        0x03: 'accelerometer',
        0x04: 'gyroscope',
        0x05: 'magnetometer',
        0x06: 'light',
        0x07: 'proximity',
        0x08: 'heart_rate',
        0x09: 'steps',
      };

      const unitMap = {
        'temperature': '°C',
        'humidity': '%',
        'pressure': 'hPa',
        'accelerometer': 'm/s²',
        'gyroscope': '°/s',
        'magnetometer': 'µT',
        'light': 'lux',
        'proximity': 'cm',
        'heart_rate': 'bpm',
        'steps': 'count',
      };

      const sensorTypeName = typeMap[sensorType] || `unknown_0x${sensorType.toString(16)}`;

      sensors.push({
        id: sensorId,
        type: sensorTypeName,
        value: value,
        unit: unitMap[sensorTypeName] || '',
        timestamp: timestamp,
      });
    }

    return {
      status,
      timestamp: timestamp,
      date: new Date(timestamp * 1000),
      sensors: sensors,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle STREAM_DATA command response
   * Processes streaming sensor data packets
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Stream data packet
   */
  handleStreamData(message) {
    if (!message || !message.body) {
      throw new Error('Invalid stream data response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][StreamId(4B)][PacketSequence(2B)][DataPoints(1B)][(Timestamp(4B)][SensorValues...)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      this.onError(`Stream data failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const streamId = this.read32BE(body, offset);
    offset += 4;

    const packetSequence = (body[offset] << 8) | body[offset + 1];
    offset += 2;

    const dataPointCount = body[offset++];

    const dataPoints = [];

    for (let i = 0; i < dataPointCount; i++) {
      const pointTimestamp = this.read32BE(body, offset);
      offset += 4;

      // Parse sensor values (assuming 3-axis for accelerometer, etc.)
      const values = [];
      const x = this.readInt16BE(body, offset);
      offset += 2;
      const y = this.readInt16BE(body, offset);
      offset += 2;
      const z = this.readInt16BE(body, offset);
      offset += 2;

      values.push(x, y, z);

      dataPoints.push({
        timestamp: pointTimestamp,
        date: new Date(pointTimestamp * 1000),
        values: values,
        x: x,
        y: y,
        z: z,
      });
    }

    // Buffer the stream data
    if (this.dataBuffers.has(streamId)) {
      const buffer = this.dataBuffers.get(streamId);
      buffer.push(...dataPoints);
    }

    // Update stream info
    if (this.activeStreams.has(streamId)) {
      const streamInfo = this.activeStreams.get(streamId);
      streamInfo.dataPoints += dataPointCount;
    }

    this.onDataReceived({
      streamId,
      packetSequence,
      dataPoints,
    });

    return {
      status,
      streamId: streamId,
      packetSequence: packetSequence,
      dataPoints: dataPoints,
      count: dataPointCount,
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete: status === RESPONSE_CODES.SUCCESS,
      timestamp: Date.now(),
    };
  }

  /**
   * Read 32-bit big-endian value from buffer
   * @private
   * @param {Uint8Array} buffer - Data buffer
   * @param {number} offset - Starting offset
   * @returns {number} 32-bit value
   */
  read32BE(buffer, offset) {
    return (buffer[offset] << 24) | (buffer[offset + 1] << 16) | 
           (buffer[offset + 2] << 8) | buffer[offset + 3];
  }

  /**
   * Read signed 16-bit big-endian value from buffer
   * @private
   * @param {Uint8Array} buffer - Data buffer
   * @param {number} offset - Starting offset
   * @returns {number} Signed 16-bit value
   */
  readInt16BE(buffer, offset) {
    const value = (buffer[offset] << 8) | buffer[offset + 1];
    return value > 32767 ? value - 65536 : value;
  }

  /**
   * Read 32-bit IEEE 754 float from buffer
   * @private
   * @param {Uint8Array} buffer - Data buffer
   * @param {number} offset - Starting offset
   * @returns {number} Float value
   */
  readFloat32BE(buffer, offset) {
    const bytes = buffer.slice(offset, offset + 4);
    const view = new DataView(bytes.buffer, bytes.byteOffset, 4);
    return view.getFloat32(0, false); // false = big-endian
  }

  /**
   * Get active stream information
   * @param {number} streamId - Stream ID
   * @returns {Object|null} Stream info or null if not found
   */
  getStreamInfo(streamId) {
    return this.activeStreams.get(streamId) || null;
  }

  /**
   * Get buffered data for a stream
   * @param {number} streamId - Stream ID
   * @returns {Array} Buffered data points
   */
  getStreamBuffer(streamId) {
    return this.dataBuffers.get(streamId) || [];
  }

  /**
   * Clear buffered data for a stream
   * @param {number} streamId - Stream ID
   */
  clearStreamBuffer(streamId) {
    this.dataBuffers.set(streamId, []);
  }
}

module.exports = RealtimeHandlers;
