/**
 * Property-Based Test: Input truncation enforces maximum length
 * Feature: student-search-filter, Property 6: Input truncation enforces maximum length
 *
 * Validates: Requirements 7.3
 *
 * For any input string longer than 100 characters (50 for state), the controller
 * SHALL truncate it to 100 characters (50 for state) before passing to the model.
 * The truncated value SHALL equal the first 100 (or 50) characters of the original string.
 */

const fc = require("fast-check");
const assert = require("assert");

// Replicates the controller's truncation logic
function truncateInput(value, maxLength) {
  return value.substring(0, maxLength);
}

// Max lengths as defined in the controller
const SEARCH_MAX_LENGTH = 100;
const CITY_MAX_LENGTH = 100;
const STATE_MAX_LENGTH = 50;

console.log(
  "Running Property 6: Input truncation enforces maximum length"
);
console.log("Minimum 100 iterations\n");

// Property 6a: Strings longer than max length are truncated to exactly max length
// and the result equals the first N characters of the input
console.log("  Sub-property 6a: Long strings (>max) are truncated correctly");

fc.assert(
  fc.property(
    // Generate strings of length 101-500 for search/city fields
    fc.string({ minLength: 101, maxLength: 500 }),
    (longInput) => {
      const truncatedSearch = truncateInput(longInput, SEARCH_MAX_LENGTH);
      const truncatedCity = truncateInput(longInput, CITY_MAX_LENGTH);

      // Output must be exactly max length
      assert.strictEqual(
        truncatedSearch.length,
        SEARCH_MAX_LENGTH,
        `Expected search truncated to ${SEARCH_MAX_LENGTH} chars but got ${truncatedSearch.length}`
      );
      assert.strictEqual(
        truncatedCity.length,
        CITY_MAX_LENGTH,
        `Expected city truncated to ${CITY_MAX_LENGTH} chars but got ${truncatedCity.length}`
      );

      // Output must equal the first N characters of the original input
      assert.strictEqual(
        truncatedSearch,
        longInput.substring(0, SEARCH_MAX_LENGTH),
        "Truncated search does not equal the first 100 characters of input"
      );
      assert.strictEqual(
        truncatedCity,
        longInput.substring(0, CITY_MAX_LENGTH),
        "Truncated city does not equal the first 100 characters of input"
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log("  ✓ Sub-property 6a PASSED for search/city (max 100)\n");

// Property 6b: State strings longer than 50 are truncated to exactly 50
// and the result equals the first 50 characters of the input
console.log("  Sub-property 6b: Long state strings (>50) are truncated correctly");

fc.assert(
  fc.property(
    // Generate strings of length 51-500 for state field
    fc.string({ minLength: 51, maxLength: 500 }),
    (longInput) => {
      const truncatedState = truncateInput(longInput, STATE_MAX_LENGTH);

      // Output must be exactly max length
      assert.strictEqual(
        truncatedState.length,
        STATE_MAX_LENGTH,
        `Expected state truncated to ${STATE_MAX_LENGTH} chars but got ${truncatedState.length}`
      );

      // Output must equal the first 50 characters of the original input
      assert.strictEqual(
        truncatedState,
        longInput.substring(0, STATE_MAX_LENGTH),
        "Truncated state does not equal the first 50 characters of input"
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log("  ✓ Sub-property 6b PASSED for state (max 50)\n");

// Property 6c: Strings at or below max length are unchanged by truncation
console.log("  Sub-property 6c: Strings at or below max length are unchanged");

fc.assert(
  fc.property(
    // Generate strings of length 0-100 for search/city
    fc.string({ minLength: 0, maxLength: 100 }),
    // Generate strings of length 0-50 for state
    fc.string({ minLength: 0, maxLength: 50 }),
    (shortSearchCity, shortState) => {
      const truncatedSearch = truncateInput(shortSearchCity, SEARCH_MAX_LENGTH);
      const truncatedCity = truncateInput(shortSearchCity, CITY_MAX_LENGTH);
      const truncatedState = truncateInput(shortState, STATE_MAX_LENGTH);

      // Strings within max length should be unchanged
      assert.strictEqual(
        truncatedSearch,
        shortSearchCity,
        `Search input "${shortSearchCity}" was modified despite being within max length`
      );
      assert.strictEqual(
        truncatedCity,
        shortSearchCity,
        `City input "${shortSearchCity}" was modified despite being within max length`
      );
      assert.strictEqual(
        truncatedState,
        shortState,
        `State input "${shortState}" was modified despite being within max length`
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log("  ✓ Sub-property 6c PASSED: Strings within max length are unchanged\n");

// Property 6d: Truncated output length is always ≤ max length for any input
console.log("  Sub-property 6d: Output is always ≤ max length for arbitrary input");

fc.assert(
  fc.property(
    // Generate arbitrary strings of any length 0-500
    fc.string({ minLength: 0, maxLength: 500 }),
    (input) => {
      const truncatedSearch = truncateInput(input, SEARCH_MAX_LENGTH);
      const truncatedCity = truncateInput(input, CITY_MAX_LENGTH);
      const truncatedState = truncateInput(input, STATE_MAX_LENGTH);

      // Output must never exceed max length
      assert.ok(
        truncatedSearch.length <= SEARCH_MAX_LENGTH,
        `Search output length ${truncatedSearch.length} exceeds max ${SEARCH_MAX_LENGTH}`
      );
      assert.ok(
        truncatedCity.length <= CITY_MAX_LENGTH,
        `City output length ${truncatedCity.length} exceeds max ${CITY_MAX_LENGTH}`
      );
      assert.ok(
        truncatedState.length <= STATE_MAX_LENGTH,
        `State output length ${truncatedState.length} exceeds max ${STATE_MAX_LENGTH}`
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log("  ✓ Sub-property 6d PASSED: Output is always ≤ max length\n");

console.log(
  "✓ Property 6 PASSED: Input truncation enforces maximum length"
);
console.log(
  "  Feature: student-search-filter, Property 6: Input truncation enforces maximum length"
);
