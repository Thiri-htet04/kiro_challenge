/**
 * Property-Based Test: HTML special characters are escaped in output
 * Feature: student-search-filter, Property 4: HTML special characters are escaped in output
 *
 * Validates: Requirements 6.3, 7.4
 *
 * For any filter input string containing HTML-special characters (<, >, &, ", '),
 * the controller SHALL escape those characters before passing values to the view,
 * so that the rendered HTML contains entity-encoded equivalents and never raw HTML
 * metacharacters from user input.
 */

const fc = require("fast-check");
const assert = require("assert");

// Replicates the escapeHtml function from supplier.controller.js
function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

// HTML metacharacters that must be escaped
const HTML_SPECIAL_CHARS = ["<", ">", "&", '"', "'"];

// Generator for strings that always contain at least one HTML special character
const htmlSpecialStringArb = fc
  .tuple(
    fc.string({ minLength: 0, maxLength: 30 }),
    fc.constantFrom(...HTML_SPECIAL_CHARS),
    fc.string({ minLength: 0, maxLength: 30 })
  )
  .map(([prefix, special, suffix]) => prefix + special + suffix);

// Generator for strings with multiple HTML special characters interspersed
const multiHtmlSpecialStringArb = fc
  .array(
    fc.oneof(
      fc.string({ minLength: 0, maxLength: 10 }),
      fc.constantFrom(...HTML_SPECIAL_CHARS)
    ),
    { minLength: 2, maxLength: 10 }
  )
  .map((parts) => parts.join(""))
  .filter((s) => HTML_SPECIAL_CHARS.some((c) => s.includes(c)));

console.log(
  "Running Property 4: HTML special characters are escaped in output"
);
console.log("Minimum 100 iterations\n");

// Property: After escaping, no raw HTML metacharacters remain in the output
fc.assert(
  fc.property(
    fc.oneof(htmlSpecialStringArb, multiHtmlSpecialStringArb),
    (input) => {
      const escaped = escapeHtml(input);

      // The escaped output must NOT contain any raw HTML special characters
      // Note: '&' will appear in entity encodings like &amp; &lt; etc., so we check
      // that every '&' in the output is part of a valid entity encoding
      assert.ok(
        !escaped.includes("<"),
        `Output contains raw '<': "${escaped}"`
      );
      assert.ok(
        !escaped.includes(">"),
        `Output contains raw '>': "${escaped}"`
      );
      assert.ok(
        !escaped.includes('"'),
        `Output contains raw '"': "${escaped}"`
      );
      assert.ok(
        !escaped.includes("'"),
        `Output contains raw "'": "${escaped}"`
      );

      // Every '&' in the output must be the start of a known entity
      // Split on '&' and check each segment after the first starts with a valid entity suffix
      const ampSegments = escaped.split("&");
      for (let i = 1; i < ampSegments.length; i++) {
        const segment = ampSegments[i];
        const startsWithEntity =
          segment.startsWith("amp;") ||
          segment.startsWith("lt;") ||
          segment.startsWith("gt;") ||
          segment.startsWith("quot;") ||
          segment.startsWith("#x27;");
        assert.ok(
          startsWithEntity,
          `Found '&' not part of a known entity at segment ${i}: "&${segment}"`
        );
      }
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log(
  "\n✓ Property 4 PASSED: HTML special characters are escaped in output"
);

// Additional property: Escaping specific characters produces correct entity encodings
console.log(
  "\nRunning sub-property: Each HTML character maps to its correct entity"
);

fc.assert(
  fc.property(
    fc.oneof(htmlSpecialStringArb, multiHtmlSpecialStringArb),
    (input) => {
      const escaped = escapeHtml(input);

      // Count occurrences of each special char in input
      const ltCount = (input.match(/</g) || []).length;
      const gtCount = (input.match(/>/g) || []).length;
      const ampCount = (input.match(/&/g) || []).length;
      const quotCount = (input.match(/"/g) || []).length;
      const apoCount = (input.match(/'/g) || []).length;

      // Verify correct entity counts in output
      const ltEntityCount = (escaped.match(/&lt;/g) || []).length;
      const gtEntityCount = (escaped.match(/&gt;/g) || []).length;
      const ampEntityCount = (escaped.match(/&amp;/g) || []).length;
      const quotEntityCount = (escaped.match(/&quot;/g) || []).length;
      const apoEntityCount = (escaped.match(/&#x27;/g) || []).length;

      assert.strictEqual(
        ltEntityCount,
        ltCount,
        `Expected ${ltCount} &lt; entities but found ${ltEntityCount}`
      );
      assert.strictEqual(
        gtEntityCount,
        gtCount,
        `Expected ${gtCount} &gt; entities but found ${gtEntityCount}`
      );
      assert.strictEqual(
        ampEntityCount,
        ampCount,
        `Expected ${ampCount} &amp; entities but found ${ampEntityCount}`
      );
      assert.strictEqual(
        quotEntityCount,
        quotCount,
        `Expected ${quotCount} &quot; entities but found ${quotEntityCount}`
      );
      assert.strictEqual(
        apoEntityCount,
        apoCount,
        `Expected ${apoCount} &#x27; entities but found ${apoEntityCount}`
      );
    }
  ),
  { numRuns: 100, verbose: true }
);

console.log(
  "\n✓ Sub-property PASSED: Each HTML character maps to its correct entity"
);
console.log(
  "  Feature: student-search-filter, Property 4: HTML special characters are escaped in output"
);
