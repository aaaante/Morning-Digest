# Morning Digest

Five n8n workflows that read three sources and send one
message in the morning.

---

An automated process earns its place only when people stop checking it
by hand. That trust is built from ordinary, checkable things: the
result arrives on schedule, anything absent is named rather than
hidden, and one broken source costs one section instead of the whole
run.

So every workflow I build starts from the same three questions.

**What counts as an answer.**
**What happens to the piece that goes missing.**
**Who takes the system over without me.**

This repository is those questions answered on a real system: three
collectors, one orchestrator, one aggregator, running daily against
Reddit, X and the n8n release notes.

---

## What counts as an answer

Not only a result. "Nothing new today" is a complete answer, and the
system records it as one — a source with nothing to report and a source
that failed must never look the same.

The orchestrator waits for every source to report, but not
indefinitely. It polls the results table, stops the moment the last
collector has written a row, and gives up after a fixed window. That
window came from watching real runs, not from a number that felt about
right.

The waiting condition is deliberately "has everyone answered", not "did
everyone succeed". A collector that reports a problem has finished;
polling it again would only re-read the same row and burn the rest of
the window.

Each collector has two routes to its data. If the feed does not answer,
the page is read directly, or the API is called instead. One parser
handles both and emits the same fields either way, so nothing
downstream knows or cares which route answered.

---

## What happens to the piece that goes missing

Most of the design went here.

A source that stayed silent gets a row of its own — an hourglass where
its result should be — and the message says which source it is and the
time the run stopped waiting for it. Not a shorter digest. A digest
that names the gap.

Four states, and they are never collapsed into each other:

| | Meaning |
|---|---|
| the content | the source answered and had something |
| **nothing new** | the source answered and had nothing — a real answer |
| **⏳ nothing in yet** | it did not answer in time; it may still |
| **⚠️ reported a problem** | it finished and produced nothing usable |

A result that turns up after the run gave up on it is still written
down, and it outranks the placeholder: the record keeps both what was
known at the deadline and what arrived afterwards. A failure lands in
the error log with the exact node that broke. Nothing leaves without a
trace.

---

## Who takes it over without me

The instructions live inside the workflows, beside the steps they
describe, written for someone who was not there when it was built.
Every node carries a note saying what it is for and what to check; each
canvas carries sticky notes covering the stages. The setup guide is the
order to do things in — not a substitute for reading the thing itself.

The three collectors share one skeleton. Change the source and the same
structure reads something completely different: two routes to the data,
one parser, one deduplication key, one row written at the end. Read one
collector and you have read all three.

---

## The database is the memory

Three tables hold what has already been sent, one per source. Their
contents are never read to build the digest — they exist so the
database can answer whether an item is new.

That answer is a `UNIQUE` constraint, not a lookup anyone performs. A
collector does not check first; it writes, and reads the database's
refusal as "already sent, move on".

```
guid                   url                                            posted
t3_1v6oyhn             reddit.com/r/n8n/comments/1v6oyhn/...          2026-07-26
2080205027470196888    x.com/example/status/2080205027470196888       2026-07-23
n8n@2.32.5             github.com/n8n-io/n8n/releases/tag/n8n@2.32.5  2026-07-24
```

The key comes out of the item's own link, not out of a field the source
happens to provide — because two different routes to the same item are
guaranteed to agree on the link and not guaranteed to agree on anything
else.

---

## Underneath

The parts nobody notices until they are needed. Every failure is logged
with the step that produced it and reaches the messenger straight away.
Every morning records what the run cost in model tokens. Nothing
arrives twice.

None of it is interesting to look at. It is what keeps an automated
process trusted while everyone around it is busy with something else.

---

## Deliberately not an agent

A language model does one job here: writing the summaries. That is the
step where it is genuinely the best tool, and it is the only step it
touches.

The order of operations, the timing, what goes into the message and
when — all of it is explicit logic in named steps. You can see every
one, change any one, and the rest keeps working. When something breaks,
the error names the step rather than the system.

---

## How it fits together

```
01 Orchestrator      starts the three collectors, waits, hands over
02 n8n Releases   ┐
03 Worker X       ├  one source each: read, deduplicate, summarise
04 Worker Reddit  ┘
05 Aggregator        builds one message and sends it
```

Collectors run independently and report by writing one row to a shared
table. That row is the entire contract between them: which source, what
state, and the text if there is any. The orchestrator never reads a
source and the aggregator never knows one exists.

---

## What is in here

```
workflows/   the five workflow files
schema-sql/  the database, run once before the first import
code/        the code nodes, extracted so they can be read and diffed
SETUP.md     how to get it running
```

`code/` is a copy for reading. The workflows are the source of truth.

---

## Getting it running

[Step-by-step setup](SETUP.md) — nine steps, including two checks that prove the
failure reporting works. Those are worth doing: they cover the half of
the system you cannot verify by watching it succeed.

---

## Not included

Two shared workflows are called at the end of each collector and are
delivered separately:

- **Errors Cloud** — classifies a failure and writes it to a log table
- **Token Usage** — records what each run cost in model tokens

The digest works without them. Set those nodes to continue on error or
remove them; you lose the cost record and the error history, not the
digest.

---

## Licence

See [LICENSE](LICENSE). Free to read, run and learn from; not for
resale as a product or service.

---

Built by Aleksandra Pundalova.
[LinkedIn](https://www.linkedin.com/in/aleksandra-pundalova/)

If something in your work looks like this — data spread across several
sources, has to run on a schedule, has to work without anyone watching
it — I am open to projects.
