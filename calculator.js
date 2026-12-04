'use strict';
const $ = id => document.getElementById(id);
const form = document.querySelector('form');
const tabs = [...document.querySelectorAll('nav button')];
const details = document.querySelector('details');
const actions = ['Convert', 'Round value', 'Add operands', 'Multiply operands'];
let mode = 0;

const lightMode = $('lightMode');
const themeKey = 'csarch2-binary64-theme';

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  lightMode.setAttribute('aria-checked', String(theme === 'light'));
}

try {
  if (localStorage.getItem(themeKey) === 'light') setTheme('light');
} catch {
  // Storage may be unavailable when opening the calculator as a local file.
}

lightMode.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  setTheme(theme);
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // The selected theme still applies for this page visit.
  }
});

function resetErrors() {
  for (const id of ['first', 'second', 'precision']) {
    $(id).removeAttribute('aria-invalid');
    $(id + 'Error').textContent = '';
  }
}

function clear(message = '') {
  $('status').textContent = message;
  $('status').removeAttribute('data-error');
  $('copyStatus').textContent = '';
  $('encoding').hidden = $('rounded').hidden = $('roundingCopy').hidden = details.hidden = true;
  copyValues.clear();
}

function calculate(focusErrors = false) {
  clear();
  resetErrors();
  const invalid = [];
  const read = (id, parse) => {
    try { return parse($(id).value); }
    catch (error) {
      $(id).setAttribute('aria-invalid', 'true');
      $(id + 'Error').textContent = error.message;
      invalid.push(id);
    }
  };
  let values, calculation, word;
  if (mode === 1) {
    const precision = read('precision', text => {
      const p = Number(text);
      if (!text.trim() || !Number.isInteger(p) || p < 1 || p > 1024)
        throw Error('Choose a whole number from 1 to 1024.');
      return p;
    });
    values = read('first', text => Binary64.rounding(text, $('format').value === 'binary' ? 2 : 10, precision ?? 4));
  } else {
    const a = read('first', text => Binary64.parseOperand(text, $('format').value));
    const b = mode > 1 ? read('second', text => Binary64.parseOperand(text, $('format').value)) : 0n;
    if (!invalid.length) {
      calculation = mode > 1 ? Binary64.operate(mode === 2 ? 'add' : 'multiply', a, b) : null;
      word = calculation ? calculation.word : a;
    }
  }
  if (invalid.length) {
    $('status').textContent = 'Check the highlighted inputs.';
    $('status').dataset.error = 'true';
    if (focusErrors) $(['first', 'second', 'precision'].find(id => invalid.includes(id))).focus();
    return;
  }
  if (mode === 1) {
    const names = [...document.querySelectorAll('#rounded dt')].map(node => node.textContent);
    document.querySelectorAll('#rounded dd').forEach((node, i) => node.textContent = values[i]);
    copyValues.set('rounding', names.map((name, i) => name + ': ' + values[i]).join('\n'));
    $('rounded').hidden = $('roundingCopy').hidden = false;
  } else {
    const result = Binary64.formatWord(word);
    $('part0').textContent = result.sign;
    $('part1').textContent = result.exponent;
    $('part2').textContent = result.fraction;
    $('hex').textContent = result.hex;
    $('decimal').textContent = result.decimal;
    $('classification').textContent = result.classification;
    $('decRow').hidden = mode === 0;
    $('encoding').hidden = false;
    copyValues.set('binary', result.sign + ' ' + result.exponent + ' ' + result.fraction);
    copyValues.set('hex', result.hex);
    copyValues.set('decimal', result.decimal);
    if (calculation) {
      document.querySelector('ol').replaceChildren(...calculation.steps.map(step => {
        const item = document.createElement('li');
        item.textContent = step;
        return item;
      }));
      details.hidden = false;
    }
  }
  $('status').textContent = 'Result updated.';
}

// Clipboard access can be denied on local files. Keep the full result selectable.
const copyValues = new Map();
let copyRequest = 0;
document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
  const request = ++copyRequest;
  const text = copyValues.get(button.dataset.copy);
  if (text === undefined) return;
  try {
    await navigator.clipboard.writeText(text);
    if (request === copyRequest && copyValues.get(button.dataset.copy) === text)
      $('copyStatus').textContent = 'Copied to clipboard.';
  } catch {
    if (request !== copyRequest || copyValues.get(button.dataset.copy) !== text) return;
    $('manualCopy').value = text;
    $('copyDialog').showModal();
    $('manualCopy').focus();
    $('manualCopy').select();
    $('copyStatus').textContent = 'Clipboard unavailable. Select and copy the result in the dialog.';
  }
}));

function formatLabels() {
  const binary = $('format').selectedIndex === 1;
  $('precisionLabel').firstElementChild.textContent = binary ? 'Significant bits' : 'Significant digits';
  $('first').placeholder = binary ? '1.10101' : $('format').selectedIndex === 2 ? '3FF8000000000000' : '13.25';
  $('second').placeholder = $('first').placeholder;
  const hint = mode === 1
    ? 'Use fixed-point ' + (binary ? 'binary (0 and 1)' : 'decimal') + ', such as ' + (binary ? '1.10101' : '-36.6265') + '. Scientific notation is not accepted here.'
    : $('format').value === 'hex'
      ? 'Enter 16 hexadecimal digits, such as 3FF8000000000000. An optional 0x prefix is accepted.'
      : 'Examples: 13.25, -0, 1e-3, Infinity, or NaN.';
  $('firstHint').textContent = hint;
  $('secondHint').textContent = hint;
}
const saved = [['13.25', '', '4', 0], ['-36.6265', '', '4', 0], ['1.5', '0.25', '4', 0], ['1.5', '0.25', '4', 0]];

function selectMode(i) {
  mode = i;
  const [a, b, p, f] = saved[i];
  $('first').value = a;
  $('second').value = b;
  $('precision').value = p;
  $('format').selectedIndex = f;
  $('format').options[1].hidden = i !== 1;
  $('format').options[2].hidden = i < 2;
  $('format').options[1].disabled = i !== 1;
  $('format').options[2].disabled = i < 2;
  $('formatLabel').hidden = i === 0;
  $('secondLabel').hidden = i < 2;
  $('second').disabled = i < 2;
  $('second').required = i > 1;
  $('precisionLabel').hidden = i !== 1;
  $('precision').disabled = i !== 1;
  $('firstLabel').textContent = ['Decimal value', 'Value', 'Operand A', 'Operand A'][i];
  tabs.forEach((tab, index) => tab.setAttribute('aria-pressed', String(i === index)));
  document.querySelector('h1').textContent = tabs[i].textContent;
  document.querySelector('.action').textContent = actions[i];
  formatLabels();
  calculate();
}
tabs.forEach((tab, i) => tab.addEventListener('click', () => {
  saved[mode] = [$('first').value, $('second').value, $('precision').value, $('format').selectedIndex];
  selectMode(i);
}));
form.addEventListener('input', event => {
  if (['first', 'second', 'precision'].includes(event.target.id)) {
    event.target.removeAttribute('aria-invalid');
    $(event.target.id + 'Error').textContent = '';
  } else if (event.target.id === 'format') resetErrors();
  formatLabels();
  clear('Submit to see the updated result.');
});
form.addEventListener('submit', event => {
  event.preventDefault();
  calculate(true);
});
selectMode(0);
