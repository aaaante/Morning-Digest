# \# Setup

# 

# From nothing to a digest in your inbox. Follow the steps in order —

# each one depends on the one before it.

# 

# You need: an n8n instance, a PostgreSQL database, a Telegram bot, and

# API keys for two language models.

# 

# \*\*The workflows explain themselves.\*\* Every node carries a note saying

# what it is for and what to check, and each canvas has sticky notes

# covering the stages. This guide is the order to do things in; the

# workflows are where you look up what a particular part does. If you are

# unsure about a node, open it — the answer is usually there.

# 

# \---

# 

# \## 1 · Database

# 

# Run once, against an empty database:

# 

# ```

# schema-sql/01\_schema.sql

# ```

# 

# It creates four tables in a schema called `case`:

# 

# | Table | Holds |

# |---|---|

# | `digest\\\_results` | one row per source per morning — the state of the run |

# | `reddit\\\_rss` | Reddit posts already reported |

# | `x\\\_rss` | X posts already reported |

# | `n8n\\\_releases` | n8n releases already reported |

# 

# \*\*The three source tables are the memory of the system.\*\* Their

# content is never read to build the digest. They exist so the database

# itself can answer "have I sent this already".

# 

# That answer is the primary key, not a check anybody performs. In all

# three tables the key is `guid` — the item's own identifier, taken out

# of its link. A collector does not look an item up before storing it: it

# stores it, and if the database refuses the row because that key is

# already there, the refusal \*is\* the answer — this one has been sent,

# move to the next. Nothing to configure, nothing to maintain.

# 

# There is a second file, `schema-sql/02\\\_error\\\_log\\\_token\\\_usage.sql`. It

# creates the two tables used by the error logger and the token counter —

# the workflows that are delivered separately. If you do not have those,

# skip it.

# 

# \*\*The schema is called `case`, which is a reserved word in SQL.\*\* In

# hand-written queries it must be quoted:

# 

# ```sql

# SELECT \* FROM "case".digest\_results;

# ```

# 

# n8n quotes it for you, so the workflows are unaffected.

# 

# \*\*Check it worked:\*\*

# 

# ```sql

# SELECT table\_name FROM information\_schema.tables

# WHERE table\_schema = 'case'

# ORDER BY table\_name;

# ```

# 

# Four rows: `digest\\\_results`, `n8n\\\_releases`, `reddit\\\_rss`, `x\\\_rss`.

# Six if you also ran the second file.

# 

# \---

# 

# \## 2 · Import the workflows

# 

# Import all five, in any order:

# 

# ```

# 01 Morning Digest Orchestrator

# 02 n8n Releases

# 03 Worker X

# 04 Worker Reddit

# 05 Digest Aggregator

# ```

# 

# They will not run yet. Steps 3 to 6 make them runnable.

# 

# \---

# 

# \## 3 · Credentials

# 

# Open each workflow and connect your own accounts. n8n stores these

# centrally; nothing sensitive lives inside the workflow files.

# 

# | Credential | Needed in | Nodes |

# |---|---|---|

# | PostgreSQL | all five | every database node |

# | OpenAI | 02, 03, 04 | `OpenAI Chat Model` |

# | DeepSeek | 02, 03, 04 | `DeepSeek Chat Model` |

# | Telegram | 05 | `Send Final Message` |

# 

# DeepSeek is the stand-in used when OpenAI fails. Both can point at the

# same provider if you prefer — the summarising step then depends on

# that one provider, and an outage there costs the summary for whichever

# source was being processed. That source reports a warning; the other

# two are unaffected.

# 

# \---

# 

# \## 4 · Link the workflows to each other

# 

# This step is what makes five files behave as one system. The

# orchestrator reaches each collector, and the aggregator is reached at

# the end; these links are what carry a run from one workflow to the

# next.

# 

# Every node with an arrow icon calls another workflow \*\*by an internal

# id\*\*. Those ids belong to the machine this was built on. Open each

# node and pick the right workflow from the dropdown.

# 

# | Workflow | Nodes to set |

# |---|---|

# | 01 | `n8n Releases`, `X RSS`, `Reddit RSS`, `Call '05 Digest Aggregator'` |

# | 02 | `Call 'Token Usage'`, `Call 'Errors Cloud'` |

# | 03 | `Call 'Token Usage'`, `Call 'Errors Cloud'` |

# | 04 | `Call 'Token Usage'`, `Call 'Errors Cloud'` |

# | 05 | `Call 'Errors Cloud'` |

# 

# Setting all of them once, here, is what makes the first run behave the

# way the rest of this guide describes.

# 

# \*\*`Token Usage` and `Errors Cloud` are not in this package.\*\* They are

# two shared workflows delivered separately: one records what each run

# cost in model tokens, the other classifies failures and writes them to

# a log table.

# 

# If you do not have them, the digest still works. On each of those

# nodes, set \*\*Settings → On Error → Continue\*\*, or delete the node.

# What you lose is the cost record and the error history — not the

# digest.

# 

# \---

# 

# \## 5 · Failure alerts

# 

# In each of the five workflows: \*\*Settings → Error Workflow\*\* → choose

# your error handler.

# 

# This is what tells you when a whole workflow stops, rather than a

# single step inside it. Steps handle their own failures and report

# them; this covers the case where the workflow itself cannot continue.

# 

# If you do not have an error-handling workflow yet, n8n's own template

# is enough to start with. Anything that sends you a message covers this.

# 

# \---

# 

# \## 6 · Sources

# 

# Two of the three need nothing. One needs a key, and one needs an

# environment variable.

# 

# \### 02 n8n Releases

# 

# Nothing to configure. Both the release feed and the GitHub API are

# public.

# 

# \### 03 Worker X

# 

# The main feed needs nothing.

# 

# The spare source, `Scrape X Profile (Fallback)`, calls a scraping

# service. It is a paid service that issues a free API key with a

# monthly allowance — comfortably enough for one run a day. Sign up,

# then set the key on that node.

# 

# Without a key the spare is unavailable and the worker relies on the

# main feed alone. That is a working configuration; you simply have no

# second route if the feed goes down.

# 

# \### 04 Worker Reddit

# 

# The main feed needs nothing.

# 

# The spare source reads through a mirror service and needs a feed id.

# That id is \*\*not\*\* stored in the workflow — it is read from an

# environment variable on the machine running n8n.

# 

# \*\*On a local or self-hosted instance\*\* that means the `.env` file n8n

# reads at start. It sits next to your `docker-compose.yml`, or in the

# n8n home directory for a bare install. Add a line:

# 

# ```

# FETCHRSS\_FEED\_KEY=your-feed-id

# ```

# 

# Then:

# 

# 1\. Restart n8n. Environment variables are read once, at start — a

# &#x20;  running instance will not pick up a new line.

# 2\. Reopen `Load Reddit RSS (Fallback)` and check that the URL field

# &#x20;  previews the full address with the id filled in.

# 

# \*\*On n8n Cloud\*\*, arbitrary environment variables are not available in

# expressions. Use n8n's own Variables feature instead, or put the id

# directly in the node and accept that it travels with every export.

# 

# \*\*Why not simply type it into the node.\*\* An id typed into a node goes

# with the workflow: into every export, every backup, and the diff of

# every change afterwards. Kept in the environment it stays on your

# server, and rotating it is one line instead of an edit to the

# workflow.

# 

# \---

# 

# \## 7 · Recipient and delivery time

# 

# \*\*Recipient.\*\* In `05 Aggregator`, node `Send Final Message`: set the

# Telegram chat id that should receive the digest.

# 

# \*\*Time.\*\* In `01 Orchestrator`, node `Schedule Trigger`: the hour the

# run starts. Set once, here, and nowhere else.

# 

# \*\*Time zone.\*\* The timestamp printed at the top of the message is set

# inside `Build Digest Message` in `05`. Change it if you are not in the

# same zone as the machine.

# 

# \---

# 

# \## 8 · First run

# 

# Open `01 Orchestrator` and run it by hand.

# 

# \*\*What should happen:\*\*

# 

# 1\. Three collectors start at once.

# 2\. Each writes a row to `digest\\\_results` when it finishes.

# 3\. The orchestrator waits until all three have written something.

# 4\. The aggregator builds one message and sends it.

# 

# \*\*How long it takes.\*\* When all three answer, about fifteen seconds —

# the run stops waiting the moment the last one reports. Longer than

# that means one source is slower than the others: the orchestrator

# checks again every fifteen seconds, up to four times, so a late source

# moves the digest out in fifteen-second steps. If a source never

# answers at all, the message goes at roughly one minute with that

# section marked as not received.

# 

# \*\*Check the database:\*\*

# 

# ```sql

# SELECT source, status, created\_at

# FROM "case".digest\_results

# WHERE run\_id = (SELECT run\_id FROM "case".digest\_results

# &#x20;               ORDER BY created\_at DESC LIMIT 1);

# ```

# 

# Three rows, one per source. `status` should be a green tick.

# 

# \*\*Check Telegram.\*\* One message, three sections.

# 

# \---

# 

# \## 9 · Check that failures are visible

# 

# Worth doing once, because it is the part of the system you will care

# about later and the part you cannot verify by watching it succeed.

# 

# \*\*Test A — a source that does not answer.\*\*

# 

# Disable one of the three collector nodes in `01`, then run it.

# 

# Expected: the run waits about a minute, then sends a digest with two

# sections and, in place of the third:

# 

# ```

# ⏳ Nothing in yet - the digest stopped waiting at <time>

# ```

# 

# In the database, that source has a row with an hourglass status.

# 

# \*\*Test B — a source that breaks.\*\*

# 

# Put a nonsense address into one collector's main source node, then run

# it.

# 

# Expected: the collector falls back to its spare source. If the spare

# also fails, the digest shows a warning line for that source and the

# failure is written to your error log with the exact node that broke.

# 

# Re-enable everything afterwards.

# 

# \*\*Then publish all five.\*\* Each workflow has its own Active switch, and

# a workflow that is not active is never called — even when the

# orchestrator points at it correctly. Turn all five on, then check that

# `Schedule Trigger` in `01 Orchestrator` is set to the hour you want.

# That is the last step: from here it runs on its own.

# 

# \---

# 

# \## Something is wrong

# 

# | Symptom | Most likely cause |

# |---|---|

# | Nothing arrives, run shows as successful | Step 4 — a workflow link still points at the original id |

# | Nothing arrives, no run at all | The workflow is not active, or the schedule is off |

# | A source is always "nothing in yet" | It needs longer than the wait; widen `Wait Before Re-check` in `01` |

# | Reddit spare never works | Step 6 — the variable is missing, or n8n was not restarted after adding it |

# | A database node errors on the table | Step 1 was not run, or the credential points at the wrong database |

# | `syntax error at or near "case"` | The schema name needs quotes in hand-written SQL |

# 

# For anything else, the error log table holds one row per failure with

# the workflow, the node and the raw message.

