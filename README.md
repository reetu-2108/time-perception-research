# Time Perception Research

Browser-based pilot tools for collecting and analyzing human time-estimation data.

## Current MVP

The first experiment app is in `frontend/`.

Start the local app:

```text
npm start
```

Then open:

```text
http://127.0.0.1:3000
```

If port `3000` is already in use, run:

```text
npm run start:3001
```

Then open:

```text
http://127.0.0.1:3001
```

The app runs randomized duration-estimation trials across normal and cognitive-load conditions, records estimates, computes error metrics, shows a basic results chart, automatically saves completed sessions to `data/raw/`, and exports session data as CSV or JSON.

## Dataset Workflow

After each participant completes the experiment, the local backend automatically saves a CSV and JSON file into:

```text
data/raw/
```

It keeps one file pair per participant/session:

```text
data/raw/time-perception-P001.csv
data/raw/time-perception-P001.json
data/raw/time-perception-P002.csv
```

The `Download CSV` and `Download JSON` buttons are still available as backups.

Later, combine and clean those files into:

```text
data/processed/combined_trials.csv
```

This keeps the original records untouched while giving you a clean dataset for analysis and modeling.

## Analysis

After collecting participant sessions, run:

```text
python3 notebooks/analyze_trials.py
```

The script combines all session CSVs from `data/raw/`, writes:

```text
data/processed/combined_trials.csv
```

and prints a summary comparing normal trials against cognitive-load trials.

## Dashboard

With the local server running, open:

```text
http://127.0.0.1:3000/dashboard.html
```

If you are using the alternate port:

```text
http://127.0.0.1:3001/dashboard.html
```

The dashboard shows participant count, total trials, normal vs cognitive-load accuracy, memory accuracy, a condition comparison chart, and recent saved sessions.

## Data Fields

- `participantId`
- `sessionStartedAt`
- `trialNumber`
- `condition`
- `durationMs`
- `memoryTarget`
- `memoryResponse`
- `memoryCorrect`
- `estimateMs`
- `errorMs`
- `absoluteErrorMs`
- `responseLatencyMs`
- `shownAt`
- `completedAt`
- `userAgent`

## Next Milestones

1. Run 2-3 pilot sessions to validate saving and dashboard summaries.
2. Collect Pilot Study v1 data from 10 participants.
3. Write a short findings summary from the combined dataset.
4. Train predictive models after collecting enough participant data.
