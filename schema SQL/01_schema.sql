CREATE SCHEMA IF NOT EXISTS "case";

CREATE TABLE IF NOT EXISTS "case".digest_results (
    run_id       text,
    source       text,
    status       text,
    created_at   text,
    digest_text  text
);

CREATE TABLE IF NOT EXISTS "case".reddit_rss (
    run_id     text,
    guid       text NOT NULL,
    url        text,
    item_text  text,
    posted     text,
    CONSTRAINT reddit_rss_pkey PRIMARY KEY (guid)
);

CREATE INDEX IF NOT EXISTS reddit_rss_run_id_idx
    ON "case".reddit_rss USING btree (run_id);

CREATE TABLE IF NOT EXISTS "case".x_rss (
    run_id     text,
    guid       text NOT NULL,
    url        text,
    item_text  text,
    posted     text,
    CONSTRAINT x_rss_pkey PRIMARY KEY (guid)
);

CREATE INDEX IF NOT EXISTS x_rss_run_id_idx
    ON "case".x_rss USING btree (run_id);

CREATE TABLE IF NOT EXISTS "case".n8n_releases (
    run_id     text,
    guid       text NOT NULL,
    url        text,
    item_text  text,
    posted     text,
    CONSTRAINT n8n_releases_pkey PRIMARY KEY (guid)
);

CREATE INDEX IF NOT EXISTS n8n_releases_run_id_idx
    ON "case".n8n_releases USING btree (run_id);