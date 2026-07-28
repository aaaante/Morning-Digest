// 01 🔥⬆️ Morning Digest Orchestrator | Case
// Node: Validator, Evaluate Source Results
//
// Extracted from the workflow file so it can be read and diffed.
// The workflow is the source of truth - edit there, then re-export.

// ---------------------------------------------------------------
// Validator
// Decides how the run went. Reads the rows the three workers wrote for
// this run and reports, per source, whether it succeeded, warned, or
// never reported at all. Makes no routing decision itself - it only
// produces the flags the next node routes on.
//
// Row selection and status reading deliberately match
// 'Build Digest Message' in the Digest Aggregator. Both read the same
// table for the same run, so if they judged it differently the digest
// could contradict the orchestrator's own verdict about that morning.
// ---------------------------------------------------------------

// 1. Run context. Both values come from Init, so every worker row and
//    the timeout measurement are tied to the same run.
const runId = String($('Init').first().json.run_id).trim();
const startedAt = $('Init').first().json.started_at;

// 2. The contract: exactly these three sources are expected to report.
//    A source absent from this list is ignored even if it wrote a row.
const expected = ['reddit', 'x', 'releases'];

// ---- helpers ---------------------------------------------------

// 3. Sources are compared lower-case and trimmed, so casing differences
//    between workers cannot cause a false 'missing'.
function normalizeSource(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

// 4. Workers write status as an emoji or as a word, and the two are not
//    interchangeable as plain strings. This maps both forms onto three
//    internal values.
//    The U+FE0F strip matters: an emoji may or may not carry the
//    variation selector, and without removing it the comparison fails on
//    a character that is invisible in the UI. Everything below therefore
//    compares against the stripped form only.
//    Matching is by substring, not equality, so a status that carries an
//    extra word ('⚠ partial', 'failed: 402') is still recognised. This is
//    the same test the aggregator applies.
function normalizeStatus(value) {
  const status = String(value || '')
    .trim()
    .replace(/\uFE0F/g, '')
    .toLowerCase();

  if (
    status.includes('✅') ||
    status.includes('✔') ||
    status.includes('done') ||
    status.includes('success')
  ) {
    return 'success';
  }

  if (
    status.includes('⚠') ||
    status.includes('warn') ||
    status.includes('error') ||
    status.includes('fail')
  ) {
    return 'warning';
  }

  // The orchestrator's own placeholder, written for a source that never
  // reported. It is not a result - it is a record that the run stopped
  // waiting. Treated below exactly like no row at all.
  if (
    status.includes('⏳') ||
    status.includes('pending') ||
    status.includes('waiting')
  ) {
    return 'placeholder';
  }

  return 'unknown';
}

// 5. The digest text lives in one column, digest_text. It used to live
//    in a column per source, which meant every row carried two NULLs and
//    both readers had to try each name in turn. Which source a row
//    belongs to is already in `source`; storing that twice was the whole
//    problem. The aggregator reads the same field the same way.
function readText(row) {
  if (!row) return '';

  return String(row.digest_text ?? '').trim();
}

// 6. Unparseable or missing timestamps sort as oldest rather than
//    throwing off the comparison with NaN.
function getTimestamp(value) {
  const timestamp = Date.parse(String(value || '').trim());
  return Number.isFinite(timestamp) ? timestamp : 0;
}

// 7. Read what is on the table and keep only this run's rows.
//    The filter is what allows two runs to overlap without mixing.
//    A row whose run_id is empty or null belongs to no run and is
//    dropped here - see the note in the workflow's error-handling
//    sticky about why that can happen.
const rows = $input
  .all()
  .map(item => item.json)
  .filter(row => String(row.run_id || '').trim() === runId);

// 8. Choose one row per source.
//    A source can hold more than one row for the same run - a warning
//    written on one path and a success on another. The select returns
//    them in no guaranteed order, so picking "the last one seen" made
//    the verdict depend on how the database felt like answering.
//    The rule, identical to the aggregator's:
//      a) if any warning row exists for the source, only warnings are
//         considered - a problem that happened is not cancelled by a
//         later success;
//      b) among the candidates, the newest by created_at wins.
function pickRow(source) {
  const sourceRows = rows.filter(row => normalizeSource(row.source) === source);

  if (!sourceRows.length) return null;

  const warningRows = sourceRows.filter(
    row => normalizeStatus(row.status) === 'warning'
  );

  //  c) a placeholder ranks below every real row. If the source
  //     reported after the orchestrator had given up on it, the real
  //     result wins and the placeholder is ignored.
  const realRows = sourceRows.filter(
    row => normalizeStatus(row.status) !== 'placeholder'
  );

  const candidates =
    warningRows.length > 0 ? warningRows :
    realRows.length > 0 ? realRows :
    sourceRows;

  return candidates
    .slice()
    .sort((a, b) => getTimestamp(b.created_at) - getTimestamp(a.created_at))[0];
}

// 9. Buckets, filled in the next loop. Kept separate so the output can
//    name exactly which source is in which state.
const successSources = [];
const warningSources = [];
const missingSources = [];
const unknownStatusSources = [];

const branchStatuses = {};

// 10. Classify every expected source.
for (const source of expected) {
  const row = pickRow(source);

  // 10a. Four possible states per source: no row written yet, success,
  //      warning, or a status that matched neither list. Each writes a
  //      uniform entry into branchStatuses, so a consumer can render the
  //      run without re-checking the raw values.
  const status = row ? normalizeStatus(row.status) : 'missing';

  // No row at all, or only the orchestrator's placeholder: either way
  // the source has not reported. This is what all_reported is built on,
  // so a placeholder must never be mistaken for a report - otherwise
  // writing the placeholder would itself make the run look complete.
  if (!row || status === 'placeholder') {
    missingSources.push(source);
    branchStatuses[source] = {
      status: 'missing',
      emoji: '⏳',
      message: row
        ? 'Orchestrator stopped waiting for this source'
        : 'No row in digest_results yet',
      created_at: row?.created_at || '',
    };
    continue;
  }
  const rowCount = rows.filter(
    item => normalizeSource(item.source) === source
  ).length;

  const entry = {
    status,
    emoji: status === 'success' ? '✅' : status === 'warning' ? '⚠️' : '❓',
    message: readText(row),
    created_at: row.created_at || '',
    // 10b. More than one row for a source is not an error, but it is
    //      worth seeing in Executions: it means two paths in that worker
    //      both wrote a verdict.
    rows_for_source: rowCount,
  };

  if (status === 'success') {
    successSources.push(source);
  } else if (status === 'warning') {
    warningSources.push(source);
  } else {
    unknownStatusSources.push(source);
    entry.raw_status = row.status || '';
  }

  branchStatuses[source] = entry;
}

// 11. How long the run has been waiting, measured from Init.
//     Diagnostics only - the waiting ceiling is enforced by the Wait and
//     'Retries Remaining?' nodes, not here.
const started = Date.parse(String(startedAt || '').trim());
const waitedSeconds = Number.isFinite(started)
  ? Math.round((Date.now() - started) / 1000)
  : null;

// 12. Everything that is not a clean success, in one list.
const failedSources = [
  ...warningSources,
  ...missingSources,
  ...unknownStatusSources,
];

// 13. Roll-up flags describing the run as a whole.
const allSuccess = successSources.length === expected.length;
const allFailed = successSources.length === 0;

// 13a. The field the run is routed on.
//      Waiting again only helps a source that has not written a row yet.
//      A source that reported a warning has already finished, so polling
//      would keep re-reading the same row and burn the whole window for
//      nothing. So the gate is "has everyone reported", not "did everyone
//      succeed" - a warning passes straight through and is carried into
//      the digest as a warning.
const allReported = missingSources.length === 0;

// 14. Output: a single item describing the whole run. all_reported is the
//     only field routed on; the rest is the diagnostic record you see in
//     Executions. rows carries the raw rows for that same purpose.
return [
  {
    json: {
      run_id: runId,

      all_reported: allReported,
      all_success: allSuccess,
      all_failed: allFailed,

      has_branch_issues: failedSources.length > 0,
      has_warnings: warningSources.length > 0,

      success_sources: successSources,
      warning_sources: warningSources,
      missing_sources: missingSources,
      unknown_status_sources: unknownStatusSources,
      failed_sources: failedSources,

      branch_statuses: branchStatuses,

      waited_seconds: waitedSeconds,
      rows,
    },
  },
];