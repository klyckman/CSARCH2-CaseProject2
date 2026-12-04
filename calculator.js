
'use strict';

// ==========================================
// DOM REFERENCES AND GLOBAL CONFIGURATION
// ==========================================

// Shorthand for retrieving elements by their ID.
const $ = id => document.getElementById(id);

// Main calculator form and navigation elements.
const form = document.querySelector('form');
const tabs = [...document.querySelectorAll('nav button')];
const details = document.querySelector('details');

// Button labels corresponding to each calculator mode.
const actions = [
    'Convert',
    'Round value',
    'Add operands',
    'Multiply operands'
];

// Tracks the currently selected calculator mode.
// 0 = Conversion, 1 = Rounding, 2 = Addition, 3 = Multiplication.
let mode = 0;


// ==========================================
// THEME MANAGEMENT
// Handles light and dark theme preferences
// ==========================================

const lightMode = $('lightMode');
const themeKey = 'csarch2-binary64-theme';

// Applies the selected theme to the document.
function setTheme(theme) {
    document.documentElement.dataset.theme = theme;

    lightMode.setAttribute(
        'aria-checked',
        String(theme === 'light')
    );
}

// Restore the previously saved theme preference.
try {
    if (localStorage.getItem(themeKey) === 'light') {
        setTheme('light');
    }
} catch {
    // Storage may be unavailable when opening the calculator as a local file.
}

// Toggle between light and dark themes.
lightMode.addEventListener('click', () => {
    const theme =
        document.documentElement.dataset.theme === 'light'
            ? 'dark'
            : 'light';

    setTheme(theme);

    // Save the selected theme for future visits.
    try {
        localStorage.setItem(themeKey, theme);
    } catch {
        // The selected theme still applies for this page visit.
    }
});


// ==========================================
// INPUT VALIDATION AND ERROR HANDLING
// ==========================================

// Clears validation errors from all input fields.
function resetErrors() {
    for (const id of ['first', 'second', 'precision']) {
        $(id).removeAttribute('aria-invalid');
        $(id + 'Error').textContent = '';
    }
}

// Clears previous results, status messages, and copied values.
function clear(message = '') {
    $('status').textContent = message;
    $('status').removeAttribute('data-error');
    $('copyStatus').textContent = '';

    // Hide all result sections until a new calculation is completed.
    $('encoding').hidden =
        $('rounded').hidden =
        $('roundingCopy').hidden =
        details.hidden = true;

    copyValues.clear();
}


// ==========================================
// CALCULATION ENGINE
// Processes inputs and executes the selected
// IEEE 754 binary64 operation
// ==========================================

function calculate(focusErrors = false) {
    // Reset previous calculation results and validation messages.
    clear();
    resetErrors();

    const invalid = [];

    // Reads and validates an input using the supplied parser.
    // Invalid inputs are marked and their error messages displayed.
    const read = (id, parse) => {
        try {
            return parse($(id).value);
        } catch (error) {
            $(id).setAttribute('aria-invalid', 'true');
            $(id + 'Error').textContent = error.message;

            invalid.push(id);
        }
    };

    let values, calculation, word;

    // --------------------------------------
    // Rounding operation
    // --------------------------------------
    if (mode === 1) {

        // Validate the requested precision.
        const precision = read('precision', text => {
            const p = Number(text);

            if (
                !text.trim() ||
                !Number.isInteger(p) ||
                p < 1 ||
                p > 1024
            ) {
                throw Error('Choose a whole number from 1 to 1024.');
            }

            return p;
        });

        // Perform rounding using the selected input format.
        values = read('first', text =>
            Binary64.rounding(
                text,
                $('format').value === 'binary' ? 2 : 10,
                precision ?? 4
            )
        );

    } else {

        // --------------------------------------
        // Conversion and arithmetic operations
        // --------------------------------------

        // Parse the first operand into its binary64 representation.
        const a = read('first', text =>
            Binary64.parseOperand(text, $('format').value)
        );

        // Read the second operand only for arithmetic operations.
        const b = mode > 1
            ? read('second', text =>
                Binary64.parseOperand(text, $('format').value)
            )
            : 0n;

        // Execute the selected operation only when all inputs are valid.
        if (!invalid.length) {

            calculation = mode > 1
                ? Binary64.operate(
                    mode === 2 ? 'add' : 'multiply',
                    a,
                    b
                )
                : null;

            // Extract the resulting 64-bit word.
            word = calculation ? calculation.word : a;
        }
    }


    // --------------------------------------
    // Validation result
    // --------------------------------------

    // Stop calculation if one or more inputs are invalid.
    if (invalid.length) {
        $('status').textContent = 'Check the highlighted inputs.';
        $('status').dataset.error = 'true';

        // Optionally move focus to the first invalid input.
        if (focusErrors) {
            const firstInvalid = [
                'first',
                'second',
                'precision'
            ].find(id => invalid.includes(id));

            $(firstInvalid).focus();
        }

        return;
    }


    // ======================================
    // DISPLAY CALCULATION RESULTS
    // ======================================

    // --------------------------------------
    // Rounding results
    // --------------------------------------
    if (mode === 1) {

        // Retrieve the labels for the four rounding modes.
        const names = [
            ...document.querySelectorAll('#rounded dt')
        ].map(node => node.textContent);

        // Populate the corresponding rounding results.
        document.querySelectorAll('#rounded dd').forEach((node, i) => {
            node.textContent = values[i];
        });

        // Prepare all rounding results for copying.
        copyValues.set(
            'rounding',
            names.map((name, i) =>
                name + ': ' + values[i]
            ).join('\n')
        );

        // Display the rounding results and copy button.
        $('rounded').hidden =
            $('roundingCopy').hidden = false;

    } else {

        // --------------------------------------
        // Binary64 encoding results
        // --------------------------------------

        // Convert the resulting 64-bit word into readable representations.
        const result = Binary64.formatWord(word);

        // Display the individual IEEE 754 fields.
        $('part0').textContent = result.sign;
        $('part1').textContent = result.exponent;
        $('part2').textContent = result.fraction;

        // Display hexadecimal and decimal representations.
        $('hex').textContent = result.hex;
        $('decimal').textContent = result.decimal;

        // Display the floating-point classification.
        $('classification').textContent = result.classification;

        // Show the decimal result only for arithmetic operations.
        $('decRow').hidden = mode === 0;

        // Reveal the binary64 encoding section.
        $('encoding').hidden = false;

        // Store the formatted results for clipboard operations.
        copyValues.set(
            'binary',
            result.sign + ' ' +
            result.exponent + ' ' +
            result.fraction
        );

        copyValues.set('hex', result.hex);
        copyValues.set('decimal', result.decimal);


        // --------------------------------------
        // Step-by-step arithmetic explanation
        // --------------------------------------

        // Display calculation steps when an arithmetic
        // operation produces a step-by-step solution.
        if (calculation) {

            document.querySelector('ol').replaceChildren(
                ...calculation.steps.map(step => {
                    const item = document.createElement('li');

                    item.textContent = step;

                    return item;
                })
            );

            details.hidden = false;
        }
    }

    // Announce successful calculation completion.
    $('status').textContent = 'Result updated.';
}


// ==========================================
// CLIPBOARD MANAGEMENT
// Supports copying results and provides a
// manual copy fallback when clipboard access
// is unavailable
// ==========================================

// Stores formatted results that can be copied.
const copyValues = new Map();

// Identifies the latest clipboard request.
let copyRequest = 0;

// Attach copy functionality to all copy buttons.
document.querySelectorAll('[data-copy]').forEach(button => {

    button.addEventListener('click', async () => {
        const request = ++copyRequest;

        // Retrieve the requested result.
        const text = copyValues.get(button.dataset.copy);

        if (text === undefined) {
            return;
        }

        try {
            // Attempt to copy the result using the Clipboard API.
            await navigator.clipboard.writeText(text);

            // Update the status only if this is still the latest request
            // and the copied value has not changed.
            if (
                request === copyRequest &&
                copyValues.get(button.dataset.copy) === text
            ) {
                $('copyStatus').textContent = 'Copied to clipboard.';
            }

        } catch {

            // Ignore outdated clipboard requests.
            if (
                request !== copyRequest ||
                copyValues.get(button.dataset.copy) !== text
            ) {
                return;
            }

            // Open the manual copy dialog as a fallback.
            $('manualCopy').value = text;
            $('copyDialog').showModal();

            // Focus and select the result for manual copying.
            $('manualCopy').focus();
            $('manualCopy').select();

            $('copyStatus').textContent =
                'Clipboard unavailable. Select and copy the result in the dialog.';
        }
    });

});


// ==========================================
// INPUT FORMATTING AND GUIDANCE
// Updates placeholders, labels, and hints
// based on the selected input format
// ==========================================

function formatLabels() {

    // Determine whether binary input is selected.
    const binary = $('format').selectedIndex === 1;

    // Update the precision label depending on the input format.
    $('precisionLabel').firstElementChild.textContent =
        binary ? 'Significant bits' : 'Significant digits';

    // Set appropriate input examples.
    $('first').placeholder = binary
        ? '1.10101'
        : $('format').selectedIndex === 2
            ? '3FF8000000000000'
            : '13.25';

    // Keep the second operand placeholder consistent.
    $('second').placeholder = $('first').placeholder;

    // Generate input guidance based on the current operation.
    const hint = mode === 1

        ? 'Use fixed-point ' +
          (binary ? 'binary (0 and 1)' : 'decimal') +
          ', such as ' +
          (binary ? '1.10101' : '-36.6265') +
          '. Scientific notation is not accepted here.'

        : $('format').value === 'hex'

            ? 'Enter 16 hexadecimal digits, such as 3FF8000000000000. An optional 0x prefix is accepted.'

            : 'Examples: 13.25, -0, 1e-3, Infinity, or NaN.';

    // Apply the generated guidance to both operand fields.
    $('firstHint').textContent = hint;
    $('secondHint').textContent = hint;
}


// ==========================================
// SAVED INPUT CONFIGURATIONS
// Preserves the default values for each mode
// ==========================================

const saved = [
    ['13.25', '', '4', 0],
    ['-36.6265', '', '4', 0],
    ['1.5', '0.25', '4', 0],
    ['1.5', '0.25', '4', 0]
];


// ==========================================
// MODE SELECTION
// Configures the interface for conversion,
// rounding, addition, or multiplication
// ==========================================

function selectMode(i) {
    mode = i;

    // Restore the previously saved inputs for the selected mode.
    const [a, b, p, f] = saved[i];

    $('first').value = a;
    $('second').value = b;
    $('precision').value = p;
    $('format').selectedIndex = f;

    // Configure available input formats.
    $('format').options[1].hidden = i !== 1;
    $('format').options[2].hidden = i < 2;

    $('format').options[1].disabled = i !== 1;
    $('format').options[2].disabled = i < 2;

    // Show or hide input fields depending on the selected operation.
    $('formatLabel').hidden = i === 0;
    $('secondLabel').hidden = i < 2;

    // Enable the second operand only for arithmetic operations.
    $('second').disabled = i < 2;
    $('second').required = i > 1;

    // Enable precision input only for rounding.
    $('precisionLabel').hidden = i !== 1;
    $('precision').disabled = i !== 1;

    // Update the primary input label.
    $('firstLabel').textContent = [
        'Decimal value',
        'Value',
        'Operand A',
        'Operand A'
    ][i];

    // Update the active navigation button.
    tabs.forEach((tab, index) => {
        tab.setAttribute(
            'aria-pressed',
            String(i === index)
        );
    });

    // Update the page heading and action button.
    document.querySelector('h1').textContent =
        tabs[i].textContent;

    document.querySelector('.action').textContent =
        actions[i];

    // Refresh input guidance and calculate the default result.
    formatLabels();
    calculate();
}


// ==========================================
// EVENT LISTENERS
// Handles navigation, input changes, and
// calculator form submissions
// ==========================================

// Handle calculator mode navigation.
tabs.forEach((tab, i) => {

    tab.addEventListener('click', () => {

        // Save the current mode's input values before switching.
        saved[mode] = [
            $('first').value,
            $('second').value,
            $('precision').value,
            $('format').selectedIndex
        ];

        // Load the newly selected calculator mode.
        selectMode(i);
    });

});


// Handle changes to calculator inputs.
form.addEventListener('input', event => {

    // Clear the validation error for the modified input.
    if (
        ['first', 'second', 'precision'].includes(event.target.id)
    ) {
        event.target.removeAttribute('aria-invalid');

        $(event.target.id + 'Error').textContent = '';

    } else if (event.target.id === 'format') {

        // Reset validation errors when the input format changes.
        resetErrors();
    }

    // Update input guidance.
    formatLabels();

    // Inform the user that recalculation is required.
    clear('Submit to see the updated result.');
});


// Handle calculator form submission.
form.addEventListener('submit', event => {

    // Prevent the browser's default form submission behavior.
    event.preventDefault();

    // Execute the calculation and focus the first invalid input if needed.
    calculate(true);
});


// ==========================================
// INITIALIZATION
// Load the default calculator mode on startup
// ==========================================

selectMode(0);
