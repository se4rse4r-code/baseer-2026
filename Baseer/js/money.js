'use strict';

window.BaseerMoney = {
  total: 0,
  history: [],
  receivedTotal: 0,
  receivedHistory: [],

  values: {
    '0.5': 0.5,
    '1': 1,
    '5': 5,
    '10-new': 10,
    '10': 10,
    '20': 20,
    '20-old': 20,
    '50': 50,
    '100': 100,
    '200': 200
  },

  get count() { return this.history.length; },
  get receivedCount() { return this.receivedHistory.length; },

  valueFor(prediction) {
    const label = String(prediction?.class || prediction?.label || '').trim();
    return this.values[label] ?? null;
  },

  add(prediction, target = 'wallet') {
    const value = this.valueFor(prediction);
    if (value === null) {
      const label = prediction?.class || prediction?.label || 'غير معروفة';
      return { ok: false, message: `الفئة ${label} غير مسجلة.` };
    }

    if (target === 'received') {
      this.receivedHistory.push(value);
      this.receivedTotal = Number((this.receivedTotal + value).toFixed(2));
      return { ok: true, value, total: this.receivedTotal, count: this.receivedCount };
    }

    this.history.push(value);
    this.total = Number((this.total + value).toFixed(2));
    return { ok: true, value, total: this.total, count: this.count };
  },

  undo(target = 'wallet') {
    if (target === 'received') {
      const removed = this.receivedHistory.pop();
      if (removed === undefined) return null;
      this.receivedTotal = Number((this.receivedTotal - removed).toFixed(2));
      return { removed, total: this.receivedTotal, count: this.receivedCount };
    }

    const removed = this.history.pop();
    if (removed === undefined) return null;
    this.total = Number((this.total - removed).toFixed(2));
    return { removed, total: this.total, count: this.count };
  },

  reset() {
    this.total = 0;
    this.history = [];
  },

  resetReceived() {
    this.receivedTotal = 0;
    this.receivedHistory = [];
  },

  format(amount) {
    if (amount === 0.5) return 'نص جنيه';
    return `${Number(amount).toLocaleString('ar-EG')} جنيه`;
  }
};
