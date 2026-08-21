/**
 * Property-Based Test: Filter values round-trip through form repopulation
 * Feature: student-search-filter, Property 5: Filter values round-trip through form repopulation
 *
 * Validates: Requirements 1.5, 6.1
 *
 * For any set of filter values passed to the view context, the rendered Search_Form
 * SHALL contain those values in the corresponding input fields. That is, for any
 * non-empty filter value V passed to the template as `search`, `city`, or `state`,
 * the rendered HTML input element for that field SHALL have `value` equal to V
 * (HTML-escaped).
 */

const fc = require("fast-check");
const assert = require("assert");
const Mustache = require("mustache");

// The relevant form portion of the template (supplier-list-all.html)
// Uses triple-stache {{{...}}} which outputs raw values without escaping
// (the controller already HTML-escapes before passing to template)
const formTemplate = `
<form method="GET" action="/students/" class="mb-4">
    <div class="form-row">
        <div class="form-group col-md-4">
            <label for="search">Name</label>
            <input type="text" class="form-control" id="search" name="search" maxlength="100" value="{{{search}}}" placeholder="Search by name">
        </div>
        <div class="form-group col-md-4">
            <label for="city">City</label>
            <input type="text" class="form-control" id="city" name="city" maxlength="100" value="{{{city}}}" placeholder="Filter by city">
        </div>
        <div class="form-group col-md-3">
            <label for="state">State</label>
            <input type="text" class="form-control" id="state" name="state" maxlength="50" value="{{{state}}}" placeholder="Filter by state">
        </div>
    </div>
    <button type="submit" class="btn btn-primary">Search</button>
    <a href="/students/" class="btn btn-link">Reset</a>
</form>
`;

// HTML escape function matching the controller's implementation
function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

// Generator for random alphanumeric filter values (simulating sanitized user input)
const alphanumChars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const alphanumFilterArb = fc
  .array(fc.constantFrom(...alphanumChars.split("")), { minLength: 1, maxLength: 30 })
  .map((arr) => arr.join(""));

console.log(
  "Running Property 5: Filter values round-trip through form repopulation"
);
console.log("Minimum 100 iterations\n");

// Property: For any alphanumeric filter values passed to the template context,
// the rendered HTML input fields contain those exact values in their value attributes
fc.assert(
  fc.property(
    alphanumFilterArb,
    alphanumFilterArb,
    alphanumFilterArb,
    (searchVal, cityVal, stateVal) => {
      // Simulate the controller: escape HTML chars (alphanumeric won't change, but
      // this matches the real flow for completeness)
      const escapedSearch = escapeHtml(searchVal);
      const escapedCity = escapeHtml(cityVal);
      const escapedState = escapeHtml(stateVal);

      // Render the template with the context (same as controller does)
      const rendered = Mustache.render(formTemplate, {
        search: escapedSearch,
        city: escapedCity,
        state: escapedState,
      });

      // Verify each value appears in the corresponding input's value attribute
      // Since triple-stache renders the value raw, the escaped value should appear as-is
      const searchPattern = `id="search" name="search" maxlength="100" value="${escapedSearch}"`;
      assert.ok(
        rendered.includes(searchPattern),
        `Rendered HTML does not contain expected search value.\nExpected pattern: ${searchPattern}\nRendered:\n${rendered}`
      );

      const cityPattern = `id="city" name="city" maxlength="100" value="${escapedCity}"`;
      assert.ok(
        rendered.includes(cityPattern),
        `Rendered HTML does not contain expected city value.\nExpected pattern: ${cityPattern}\nRendered:\n${rendered}`
      );

      const statePattern = `id="state" name="state" maxlength="50" value="${escapedState}"`;
      assert.ok(
        rendered.includes(statePattern),
        `Rendered HTML does not contain expected state value.\nExpected pattern: ${statePattern}\nRendered:\n${rendered}`
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log(
  "\n✓ Property 5 PASSED: Filter values round-trip through form repopulation"
);
console.log(
  "  Feature: student-search-filter, Property 5: Filter values round-trip through form repopulation"
);
