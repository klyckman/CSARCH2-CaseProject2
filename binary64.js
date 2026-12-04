'use strict';

// The same calculation core runs in a classic browser script and in Node tests.
(function (root) {
  const SIGN = 1n << 63n;
  const HIDDEN = 1n << 52n;
  const FRACTION = HIDDEN - 1n;
  const INFINITY = 0x7FF0000000000000n;
  const NAN = 0x7FF8000000000000n;
  const memory = new DataView(new ArrayBuffer(8));

  function bits(value) {
    memory.setFloat64(0, value);
    return memory.getBigUint64(0);
  }

  function number(word) {
    memory.setBigUint64(0, word);
    return memory.getFloat64(0);
  }

  function decode(word) {
    const sign = Number(word >> 63n);
    const exponent = Number((word >> 52n) & 2047n);
    const fraction = word & FRACTION;
    const classification = exponent === 2047 ? (fraction ? 'NaN' : 'Infinity')
      : exponent === 0 ? (fraction ? 'Subnormal' : 'Zero') : 'Normal';
    const magnitude = fraction + (exponent && exponent !== 2047 ? HIDDEN : 0n);
    return {sign, exponent, fraction, classification,
      integer: sign ? -magnitude : magnitude, scale: Math.max(exponent, 1) - 1075};
  }

  function parseOperand(text, format = 'decimal') {
    const s = text.trim();
    if (format === 'hex') {
      if (!/^(?:0x)?[0-9a-f]{16}$/i.test(s)) throw Error('Enter exactly 16 hexadecimal digits (optional 0x prefix).');
      return BigInt('0x' + s.replace(/^0x/i, ''));
    }
    if (format !== 'decimal') throw Error('Choose decimal or IEEE hexadecimal input.');
    if (!/^[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|Infinity|NaN)$/i.test(s))
      throw Error('Enter a decimal number, Infinity, or NaN. Scientific notation such as 1e-3 is allowed.');
    if (/nan/i.test(s)) return NAN;
    return bits(/infinity/i.test(s) ? (s.startsWith('-') ? -Infinity : Infinity) : Number(s));
  }

  function formatWord(word) {
    const binary = word.toString(2).padStart(64, '0');
    const value = number(word);
    return {binary, sign: binary[0], exponent: binary.slice(1, 12),
      fraction: binary.slice(12).match(/.{4}/g).join(' '),
      hex: '0x' + word.toString(16).toUpperCase().padStart(16, '0'),
      decimal: Object.is(value, -0) ? '-0' : String(value),
      classification: decode(word).classification};
  }

  // Work in the original radix: decimal halfway cases never pass through Number.
  function rounding(text, radix, precision) {
    if (radix !== 2 && radix !== 10) throw Error('Choose base 2 or base 10.');
    if (!Number.isInteger(precision) || precision < 1 || precision > 1024)
      throw Error('Choose a whole-number precision from 1 to 1024.');
    const s = text.trim();
    const valid = radix === 2 ? /^[+-]?(?:[01]+\.?[01]*|\.[01]+)$/ : /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
    if (!valid.test(s)) throw Error('Enter a fixed-point ' + (radix === 2 ? 'binary' : 'decimal') + ' value; do not use scientific notation.');
    const negative = s.startsWith('-');
    const [whole, fraction = ''] = s.replace(/^[+-]/, '').split('.');
    const raw = whole + fraction;
    const digits = raw.replace(/^0+/, '');
    if (!digits) return Array(4).fill(negative ? '-0' : '0');
    const keep = digits.slice(0, precision).padEnd(precision, '0');
    const tail = digits.slice(precision);
    const nonzero = /[1-9]/.test(tail);
    const first = Number(tail[0] || 0);
    const odd = Number(keep.at(-1)) % 2 === 1;
    const nearest = first > radix / 2 || (first === radix / 2 && (/[1-9]/.test(tail.slice(1)) || odd));
    const power = whole.length - (raw.length - digits.length) - precision;
    return [false, !negative && nonzero, negative && nonzero, nearest].map(increment => {
      let coefficient = BigInt((radix === 2 ? '0b' : '') + keep) + BigInt(increment);
      let scale = power;
      // A carry adds a significant digit; remove its trailing zero, retaining p digits.
      if (coefficient.toString(radix).length > precision) {
        coefficient /= BigInt(radix);
        scale++;
      }
      let result = coefficient.toString(radix);
      if (scale >= 0) result += '0'.repeat(scale);
      else {
        result = result.padStart(1 - scale, '0');
        result = result.slice(0, scale) + '.' + result.slice(scale);
      }
      return (negative ? '-' : '') + result;
    });
  }

  function operate(operation, aWord, bWord) {
    if (operation !== 'add' && operation !== 'multiply') throw Error('Choose addition or multiplication.');
    const a = decode(aWord), b = decode(bWord);
    const steps = ['Classify A as ' + a.classification + ' and B as ' + b.classification + '.'];
    const finish = (word, rounding = null) => {
      const output = formatWord(word);
      steps.push('Encode ' + output.classification.toLowerCase() + ': ' + output.hex + ' = ' + output.decimal + '.');
      return {word, steps, rounding};
    };
    if (a.classification === 'NaN' || b.classification === 'NaN') {
      steps.push('A NaN operand propagates a quiet NaN. No GRS rounding is needed.');
      return finish(NAN);
    }
    const aInf = a.classification === 'Infinity', bInf = b.classification === 'Infinity';
    if (aInf || bInf) {
      const invalid = operation === 'add' ? aInf && bInf && a.sign !== b.sign
        : a.classification === 'Zero' || b.classification === 'Zero';
      const sign = operation === 'multiply' ? a.sign ^ b.sign : (aInf ? a.sign : b.sign);
      steps.push(invalid ? 'Opposite infinities in addition, or zero times infinity, give NaN.'
        : 'The special-value rule gives signed infinity. No GRS rounding is needed.');
      return finish(invalid ? NAN : INFINITY | (sign ? SIGN : 0n));
    }
    steps.push('Decode A = ' + a.integer + ' × 2^' + a.scale + ' and B = ' + b.integer + ' × 2^' + b.scale + '.');
    let integer, scale;
    if (operation === 'add') {
      scale = Math.min(a.scale, b.scale);
      integer = (a.integer << BigInt(a.scale - scale)) + (b.integer << BigInt(b.scale - scale));
      steps.push('Align exactly at 2^' + scale + ' and add signed significands.');
    } else {
      integer = a.integer * b.integer;
      scale = a.scale + b.scale;
      steps.push('Multiply signed significands and add their exponents.');
    }
    if (!integer) {
      const sign = operation === 'multiply' ? a.sign ^ b.sign : a.sign & b.sign;
      steps.push('The exact result is zero. ' + (sign ? 'Preserve negative zero.' : 'Use positive zero under nearest, ties to even.') + ' No bits are discarded.');
      return finish(sign ? SIGN : 0n);
    }
    const sign = integer < 0n ? SIGN : 0n;
    const magnitude = integer < 0n ? -integer : integer;
    const width = magnitude.toString(2).length;
    // Keep at most 53 bits, and never retain bits below the subnormal quantum 2^-1074.
    const drop = Math.max(0, width - 53, -1074 - scale);
    let kept = magnitude >> BigInt(drop);
    const bit = k => k < 0 ? 0 : Number((magnitude >> BigInt(k)) & 1n);
    const guard = bit(drop - 1), round = bit(drop - 2);
    const sticky = Number((magnitude & ((1n << BigInt(Math.max(0, drop - 2))) - 1n)) !== 0n);
    const increment = Boolean(guard && (round || sticky || (kept & 1n)));
    scale += drop;
    const rounding = {guard, round, sticky, increment, discardedBits: drop, retained: kept, scale};
    steps.push('Normalize the exact magnitude ' + magnitude.toString(2) + '₂ × 2^' + (scale - drop) + '. Retain ' + kept.toString(2) + '₂ at scale 2^' + scale + '; discard ' + drop + ' bit(s).');
    steps.push('Guard ' + guard + ' · Round ' + round + ' · Sticky ' + sticky + '. ' + (increment ? 'Increment' : 'Keep') + ' the retained magnitude (nearest, ties to even).');
    if (increment) kept++;
    if (kept >= (1n << 53n)) {
      kept >>= 1n;
      scale++;
      steps.push('Rounding carries into a new leading bit. Shift right once and increase the exponent.');
    }
    if (!kept) {
      steps.push('The rounded magnitude underflows to zero; preserve the exact result’s sign.');
      return finish(sign, rounding);
    }
    const keptWidth = kept.toString(2).length;
    const exponent = keptWidth - 1 + scale;
    if (exponent > 1023) {
      steps.push('The rounded exponent exceeds 1023. Overflow to signed infinity.');
      return finish(sign | INFINITY, rounding);
    }
    if (exponent < -1022) {
      steps.push('The rounded result is subnormal: exponent field 0, without an implicit leading 1.');
      return finish(sign | (kept << BigInt(scale + 1074)), rounding);
    }
    const significand = kept << BigInt(53 - keptWidth);
    steps.push('The normalized exponent is ' + exponent + '; add bias 1023 to encode ' + (exponent + 1023) + '.');
    return finish(sign | (BigInt(exponent + 1023) << 52n) | (significand & FRACTION), rounding);
  }

  const api = {bits, number, decode, parseOperand, formatWord, rounding, operate};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Binary64 = api;
})(globalThis);
