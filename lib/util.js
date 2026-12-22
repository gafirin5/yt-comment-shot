'use strict';

const crypto = require('node:crypto');

class AppError extends Error {
  constructor(code, message, hint) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.hint = hint || '';
  }
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function hashString(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex');
}

function truncate(value, max) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

function toPositiveInt(value, fallback, label) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || !Number.isInteger(number)) {
    throw new AppError('USAGE', `${label || 'value'} must be a positive integer, got: ${value}`);
  }
  return number;
}

function parseDateStart(value, label) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError('USAGE', `${label || 'date'} must use YYYY-MM-DD, got: ${value}`);
  }
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('USAGE', `${label || 'date'} is not a valid date: ${value}`);
  }
  return date;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '?';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatCount(value) {
  if (value == null || value === '') return '0';
  return String(value);
}

module.exports = {
  AppError,
  escapeHtml,
  formatBytes,
  formatCount,
  hashString,
  parseDateStart,
  toPositiveInt,
  truncate
};
