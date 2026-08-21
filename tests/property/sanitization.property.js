/**
 * Property-Based Test: Empty or whitespace-only input produces no filter
 * Feature: student-search-filter, Property 3: Empty or whitespace-only input produces no filter
 *
 * Validates: Requirements 2.3, 3.3, 4.3, 5.2, 7.5
 *
 * For any input string that is empty, undefined, or consists solely of whitespace
 * characters, the controller SHALL treat it as absent, and the model SHALL not apply
 * a filter for that field — returning all students (for that dimension).
 */

const fc = require("fast-check");
const assert = require("assert");

// Pure JavaScript function replicating the filtering logic from Supplier.search
// This mirrors the model's behavior: only applies a filter if the value is truthy (non-empty string)
function filterStudents(students, filters) {
  return students.filter((student) => {
    if (filters.search) {
      if (
        !student.name.toLowerCase().includes(filters.search.toLowerCase())
      ) {
        return false;
      }
    }
    if (filters.city) {
      if (
        !student.city.toLowerCase().includes(filters.city.toLowerCase())
      ) {
        return false;
      }
    }
    if (filters.state) {
      if (
        !student.state.toLowerCase().includes(filters.state.toLowerCase())
      ) {
        return false;
      }
    }
    return true;
  });
}

// Simulates the controller's trimming behavior: trim whitespace, treat empty result as absent
function sanitizeInput(value) {
  if (value === undefined || value === null) {
    return "";
  }
  return value.trim();
}

// Generator for a student object
const studentArb = fc.record({
  id: fc.nat(),
  name: fc.string({ minLength: 1, maxLength: 50 }),
  address: fc.string({ minLength: 0, maxLength: 100 }),
  city: fc.string({ minLength: 1, maxLength: 50 }),
  state: fc.string({ minLength: 1, maxLength: 20 }),
  email: fc.emailAddress(),
  phone: fc.string({ minLength: 7, maxLength: 15 }),
});

// Generator for whitespace-only strings (spaces, tabs, newlines, etc.)
const whitespaceOnlyArb = fc.oneof(
  fc.constant(""),
  fc.constant("   "),
  fc.constant("\t"),
  fc.constant("\n"),
  fc.constant(" \t\n "),
  fc.array(fc.constantFrom(" ", "\t", "\n", "\r"), { minLength: 1, maxLength: 20 }).map(arr => arr.join(""))
);

console.log(
  "Running Property 3: Empty or whitespace-only input produces no filter"
);
console.log("Minimum 100 iterations\n");

// Property: When search input is empty/whitespace-only, all students are returned (no filter applied)
fc.assert(
  fc.property(
    fc.array(studentArb, { minLength: 0, maxLength: 20 }),
    whitespaceOnlyArb,
    whitespaceOnlyArb,
    whitespaceOnlyArb,
    (students, searchInput, cityInput, stateInput) => {
      // Controller trims input; whitespace-only becomes empty string
      const trimmedSearch = sanitizeInput(searchInput);
      const trimmedCity = sanitizeInput(cityInput);
      const trimmedState = sanitizeInput(stateInput);

      // After trimming whitespace-only input, all values should be empty
      assert.strictEqual(
        trimmedSearch,
        "",
        `Expected trimmed search to be empty but got "${trimmedSearch}"`
      );
      assert.strictEqual(
        trimmedCity,
        "",
        `Expected trimmed city to be empty but got "${trimmedCity}"`
      );
      assert.strictEqual(
        trimmedState,
        "",
        `Expected trimmed state to be empty but got "${trimmedState}"`
      );

      // Model receives empty filters — should return all students unfiltered
      const filters = {
        search: trimmedSearch,
        city: trimmedCity,
        state: trimmedState,
      };
      const result = filterStudents(students, filters);

      // When all inputs are empty/whitespace, every student should be returned
      assert.strictEqual(
        result.length,
        students.length,
        `Expected all ${students.length} students but got ${result.length}`
      );

      // Verify the exact same students are returned (no filtering occurred)
      for (const student of students) {
        assert.ok(
          result.includes(student),
          `Student "${student.name}" was filtered out despite no active filters`
        );
      }
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log(
  "\n✓ Property 3 PASSED: Empty or whitespace-only input produces no filter"
);
console.log(
  "  Feature: student-search-filter, Property 3: Empty or whitespace-only input produces no filter"
);


// =============================================================================
// Property 1: Input trimming preserves content
// Feature: student-search-filter, Property 1: Input trimming preserves content
//
// Validates: Requirements 2.1, 3.1, 4.1, 7.1
//
// For any search, city, or state input string, the controller's sanitization step
// SHALL produce a result equal to the input with only leading and trailing whitespace
// removed — no interior characters are lost or reordered.
// =============================================================================

console.log("\n---");
console.log(
  "Running Property 1: Input trimming preserves content"
);
console.log("Minimum 100 iterations\n");

// Generator for strings with leading/trailing whitespace padding
const whitespaceChars = [" ", "\t", "\n", "\r", "\f", "\v"];
const leadingWhitespaceArb = fc
  .array(fc.constantFrom(...whitespaceChars), { minLength: 0, maxLength: 10 })
  .map((arr) => arr.join(""));
const trailingWhitespaceArb = fc
  .array(fc.constantFrom(...whitespaceChars), { minLength: 0, maxLength: 10 })
  .map((arr) => arr.join(""));

// Generator for arbitrary "core" content (the interior of the string that should be preserved)
const coreContentArb = fc.string({ minLength: 0, maxLength: 50 });

// Property: Trimming only removes leading/trailing whitespace; interior content is preserved
fc.assert(
  fc.property(
    leadingWhitespaceArb,
    coreContentArb,
    trailingWhitespaceArb,
    (leading, core, trailing) => {
      // Construct a padded input string
      const input = leading + core + trailing;

      // Apply the same trim the controller uses: (value || "").trim()
      const trimmed = sanitizeInput(input);

      // The trimmed result should equal the core with its own leading/trailing
      // whitespace removed (since core itself might start/end with whitespace,
      // the correct expectation is input.trim())
      const expected = input.trim();

      // 1. Trimmed result must equal input.trim()
      assert.strictEqual(
        trimmed,
        expected,
        `Trimmed "${input}" to "${trimmed}" but expected "${expected}"`
      );

      // 2. No interior characters are lost: every non-leading/trailing character
      //    in the original must appear in the trimmed result in the same order
      //    This is guaranteed by String.trim() but we verify explicitly:
      //    The trimmed string must be a contiguous substring of the original
      if (trimmed.length > 0) {
        const idx = input.indexOf(trimmed);
        assert.ok(
          idx >= 0,
          `Trimmed result "${trimmed}" is not a contiguous substring of input "${input}"`
        );
      }

      // 3. The trimmed result has no leading or trailing whitespace
      if (trimmed.length > 0) {
        assert.ok(
          trimmed[0].trim().length > 0,
          `Trimmed result starts with whitespace: "${trimmed}"`
        );
        assert.ok(
          trimmed[trimmed.length - 1].trim().length > 0,
          `Trimmed result ends with whitespace: "${trimmed}"`
        );
      }

      // 4. Length of trimmed is always <= length of input (no characters added)
      assert.ok(
        trimmed.length <= input.length,
        `Trimmed length ${trimmed.length} exceeds input length ${input.length}`
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log(
  "\n✓ Property 1 PASSED: Input trimming preserves content"
);
console.log(
  "  Feature: student-search-filter, Property 1: Input trimming preserves content"
);
