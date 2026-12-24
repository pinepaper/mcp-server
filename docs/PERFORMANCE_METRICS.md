# Performance metrics

The server times every tool call. The numbers stay in memory on your computer and are gone when the server stops.

## Read them

Ask your assistant to call `pinepaper_get_performance_metrics`:

| Argument | What it does |
|---|---|
| `format` | `summary` (default), `detailed` or `csv` |
| `toolName` | only this tool |
| `phase` | only this part of a call: `validation`, `code_generation`, `browser_execution`, `screenshot`, `total` or `response_size` |
| `since` | only calls after this time (Unix timestamp) |
| `limit` | at most this many results (default 100) |

The summary gives, for each tool and phase, the number of calls, the average, the fastest and slowest, and the share that succeeded.

How long a call takes depends on the computer and on what is on the canvas, so compare your own numbers with each other.

## If it is slow

- **Many calls:** put them in one `pinepaper_agent_batch_execute`.
- **`screenshot` is a large part:** set `PINEPAPER_SCREENSHOT_MODE=on_request` (the default) and look once, at the end.
- **`browser_execution` is a large part:** the scene is heavy, or the computer is busy.

## Settings

| Variable | What it does | Default |
|---|---|---|
| `PINEPAPER_METRICS_ENABLED` | `false` turns timing off | `true` |
| `PINEPAPER_METRICS_RETENTION` | how many timings to keep | `1000` |
