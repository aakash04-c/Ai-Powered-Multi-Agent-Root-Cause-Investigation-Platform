import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { formatDateTime, formatScore } from "../src/utils/format.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

describe("formatDateTime", () => {
  it("returns em dash for empty or nullish values", () => {
    assert.equal(formatDateTime(null), "—");
    assert.equal(formatDateTime(undefined), "—");
    assert.equal(formatDateTime(""), "—");
  });

  it("formats a valid timestamp as YYYY-MM-DD HH:MM:SS", () => {
    const sample = new Date(2026, 9, 24, 9, 5, 7);
    assert.equal(formatDateTime(sample.toISOString()), "2026-10-24 09:05:07");
  });

  it("returns original string when value is not a valid date", () => {
    assert.equal(formatDateTime("not-a-date"), "not-a-date");
  });
});

describe("formatScore", () => {
  it("returns em dash for null, undefined, or NaN", () => {
    assert.equal(formatScore(null), "—");
    assert.equal(formatScore(undefined), "—");
    assert.equal(formatScore("invalid"), "—");
  });

  it("formats numeric scores to two decimal places", () => {
    assert.equal(formatScore(0), "0.00");
    assert.equal(formatScore(0.6789), "0.68");
    assert.equal(formatScore("0.5"), "0.50");
    assert.equal(formatScore(1), "1.00");
  });
});

describe("frontend config & routing files", () => {
  it("includes required build and test scripts in package.json", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(frontendRoot, "package.json"), "utf8")
    );
    assert.ok(pkg.scripts?.build, "Missing build script");
    assert.ok(pkg.scripts?.test, "Missing test script");
  });

  it("includes SPA rewrite rule in vercel.json", () => {
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(frontendRoot, "vercel.json"), "utf8")
    );
    assert.equal(vercelConfig.framework, "vite");
    assert.equal(vercelConfig.installCommand, "npm ci --include=dev");
    assert.equal(vercelConfig.buildCommand, "npm run build");
    assert.equal(vercelConfig.outputDirectory, "dist");
    assert.ok(Array.isArray(vercelConfig.rewrites));
    assert.ok(
      vercelConfig.rewrites.some(
        (rule) => rule.source === "/(.*)" && rule.destination === "/index.html"
      )
    );
  });

  it("uses VITE_API_BASE_URL in src/config.js", () => {
    const configSource = fs.readFileSync(
      path.join(frontendRoot, "src", "config.js"),
      "utf8"
    );
    assert.match(configSource, /VITE_API_BASE_URL/);
  });
});
