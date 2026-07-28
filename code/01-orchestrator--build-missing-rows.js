// 01 🔥⬆️ Morning Digest Orchestrator | Case
// Node: build_missing_rows
//
// Extracted from the workflow file so it can be read and diffed.
// The workflow is the source of truth - edit there, then re-export.

// ---------------------------------------------------------------
// Build Missing Rows
// Turns the validator's verdict into one row per source that never
// reported, so every expected source ends the run with exactly one
// row in digest_results describing its state.
//
// Why a row per source instead of one row holding a list: a list has
// to be encoded into a text column and decoded again by two different
// readers, and when the encoding silently produces an empty list
// nothing downstream can tell that apart from "nothing was missing".
// A row per source is read by exactly the same rule as a worker's own
// row, so there is one way to read this table and no second format.
// ---------------------------------------------------------------

const verdict = $input.first().json;

const runId = String(verdict.run_id ?? '').trim();
const missing = Array.isArray(verdict.missing_sources)
  ? verdict.missing_sources.filter(Boolean)
  : [];

// Reaching this node means the run gave up waiting, which by
// definition means at least one source never reported. An empty list
// here is a contradiction in the logic upstream, not a quiet morning -
// so it stops the run and raises an alert instead of writing nothing
// and letting the digest go out as if the check had happened.
if (!runId) {
  throw new Error('Build Missing Rows: the verdict carried no run_id.');
}

if (missing.length === 0) {
  throw new Error(
    'Build Missing Rows: reached the give-up branch with an empty missing list. ' +
    'all_reported must have been false, so this should be impossible - ' +
    'check the condition on "All Sources Complete?".'
  );
}

return missing.map(source => ({
  json: {
    run_id: runId,
    source: String(source),
    // The placeholder status. Readers rank it below any real result,
    // so a row that arrives late still wins over it.
    status: '⏳',
  },
}));