// Keep essential homepage and service-directory content visible after hydration.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("homepage service links, FAQ and review sections do not require a scroll reveal", () => {
  for (const name of ["services", "about", "faq", "testimonials"]) {
    const source = fs.readFileSync(path.join(__dirname, "../app/[locale]/home/components", name + ".tsx"), "utf8");
    assert.doesNotMatch(source, /components\/motion\/reveal|<Reveal\b|\bopacity-0\b/, name);
  }
});
