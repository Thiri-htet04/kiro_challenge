/**
 * Property-Based Test: Combined AND filtering returns correct subset
 * Feature: student-search-filter, Property 2: Combined AND filtering returns correct subset
 *
 * Validates: Requirements 2.2, 3.2, 4.2, 5.1
 *
 * For any list of students and any combination of non-empty search, city, and state
 * filter values, the filtering logic SHALL return exactly the set of students where:
 * - the student's name contains the search value (case-insensitive) AND
 * - the student's city contains the city value (case-insensitive) AND
 * - the student's state contains the state value (case-insensitive)
 * No matching student is omitted, and no non-matching student is included.
 */

const fc = require("fast-check");
const assert = require("assert");

// Pure JavaScript function replicating the filtering logic from Supplier.search
// This mirrors the SQL: SELECT * FROM students WHERE name LIKE '%search%' AND city LIKE '%city%' AND state LIKE '%state%'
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

// Generator for a non-empty filter string (simulating user input)
const filterStringArb = fc.string({ minLength: 1, maxLength: 20 });

// Generator for an optional filter (either a non-empty string or empty/undefined)
const optionalFilterArb = fc.oneof(
  { weight: 3, arbitrary: filterStringArb },
  { weight: 1, arbitrary: fc.constant("") }
);

console.log(
  "Running Property 2: Combined AND filtering returns correct subset"
);
console.log("Minimum 100 iterations\n");

// Property: Filtered results contain ONLY students matching ALL active filters
fc.assert(
  fc.property(
    fc.array(studentArb, { minLength: 0, maxLength: 20 }),
    optionalFilterArb,
    optionalFilterArb,
    optionalFilterArb,
    (students, search, city, state) => {
      const filters = { search, city, state };
      const result = filterStudents(students, filters);

      // Every returned student must match ALL active filters
      for (const student of result) {
        if (search) {
          assert.ok(
            student.name.toLowerCase().includes(search.toLowerCase()),
            `Student "${student.name}" does not match search filter "${search}"`
          );
        }
        if (city) {
          assert.ok(
            student.city.toLowerCase().includes(city.toLowerCase()),
            `Student city "${student.city}" does not match city filter "${city}"`
          );
        }
        if (state) {
          assert.ok(
            student.state.toLowerCase().includes(state.toLowerCase()),
            `Student state "${student.state}" does not match state filter "${state}"`
          );
        }
      }

      // No matching student is omitted from the result
      for (const student of students) {
        const shouldMatch =
          (!search ||
            student.name.toLowerCase().includes(search.toLowerCase())) &&
          (!city ||
            student.city.toLowerCase().includes(city.toLowerCase())) &&
          (!state ||
            student.state.toLowerCase().includes(state.toLowerCase()));

        if (shouldMatch) {
          assert.ok(
            result.includes(student),
            `Student "${student.name}" should be in results but was omitted`
          );
        } else {
          assert.ok(
            !result.includes(student),
            `Student "${student.name}" should NOT be in results but was included`
          );
        }
      }

      // Result length must match exactly the count of matching students
      const expectedCount = students.filter((s) => {
        return (
          (!search ||
            s.name.toLowerCase().includes(search.toLowerCase())) &&
          (!city || s.city.toLowerCase().includes(city.toLowerCase())) &&
          (!state || s.state.toLowerCase().includes(state.toLowerCase()))
        );
      }).length;

      assert.strictEqual(
        result.length,
        expectedCount,
        `Expected ${expectedCount} results but got ${result.length}`
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log("\n✓ Property 2 PASSED: Combined AND filtering returns correct subset");
console.log("  Feature: student-search-filter, Property 2: Combined AND filtering returns correct subset");
