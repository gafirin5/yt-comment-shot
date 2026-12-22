'use strict';

const fs = require('node:fs');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    throw new Error('Not a PNG: file is too short');
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Not a PNG: invalid signature');
  }
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('Not a PNG: first chunk is not IHDR');
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20)
  };
}

function readPngInfo(filePath) {
  const stat = fs.statSync(filePath);
  const buffer = fs.readFileSync(filePath);
  const dims = pngDimensions(buffer);
  return {
    path: filePath,
    bytes: stat.size,
    width: dims.width,
    height: dims.height
  };
}

module.exports = { pngDimensions, readPngInfo };
