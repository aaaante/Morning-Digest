// 02 🔄 n8n Releases | Case
// Node: Normalize Error
//
// Extracted from the workflow file so it can be read and diffed.
// The workflow is the source of truth - edit there, then re-export.

// ---------------------------------------------------------------
// Normalize Error
// Every failure path in this worker routes here. Whatever shape the
// failure arrived in, this node emits ONE flat record so the shared
// Errors Cloud workflow can store every failure the same way.
// ---------------------------------------------------------------

// 1. The failing item(s) handed over by an error output.
const items = $input.all();

// 2. Which node actually failed. $prevNode is the node that routed
//    into this one. Falls back to a literal when unavailable.
function getPreviousNodeName() {
  if (typeof $prevNode !== 'undefined' && $prevNode?.name) {
    return $prevNode.name;
  }

  return 'unknown_node';
}

// 3. Run id, read back from the trigger, so the failure can be tied
//    to the morning it belongs to. Wrapped in try/catch on purpose:
//    if the trigger cannot be reached the record is still emitted.
function getRunId() {
  try {
    return $('When Executed by Another Workflow').first().json.run_id || '';
  } catch {
    return '';
  }
}

// 4. Resolved once, before the map, so that in a multi-item failure
//    every record names the same failing node.
const failedNode = getPreviousNodeName();

return items.map(item => {
  const raw = item.json ?? {};

  // 5. Nodes fail in different shapes: some produce json.error, others
  //    leave the fields at the top level. Use .error when present,
  //    otherwise rebuild the same shape from the loose fields.
  const rawError =
    raw.error ??
    {
      message: raw.message ?? null,
      name: raw.name ?? null,
      stack: raw.stack ?? null,
      code: raw.code ?? null,
      status: raw.status ?? null,
      statusCode: raw.statusCode ?? null,
      statusMessage: raw.statusMessage ?? null,
    };

  // 6. The flat record Errors Cloud expects. source and workflow_name
  //    identify THIS worker - they are hardcoded and must be changed
  //    whenever this node is copied into another workflow.
  return {
    json: {
      run_id: getRunId(),

      source: 'n8n_releases',
      workflow_name: '04 Worker - n8n Releases',

      failed_node: failedNode,

      raw_error: rawError,

      worker_execution_id: String($execution.id),
      created_at: $now.toFormat('yyyy-MM-dd HH:mm:ss')
    }
  };
});