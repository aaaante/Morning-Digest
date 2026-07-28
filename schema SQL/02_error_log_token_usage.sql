CREATE TABLE IF NOT EXISTS "case".error_log (
    run_id         text,
    workflow_name  text,
    failed_node    text,
    error_message  text,
    execution_id   text,
    created_at     timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "case".token_usage (
    workflow_id        text,
    workflow_name      text,
    execution_id       text,
    input_tokens       text,
    completion_tokens  text,
    llm_model          text,
    time               text,
    run_id             text,
    currency           text,
    input_cost         numeric,
    completion_cost    numeric,
    total_cost         numeric
);