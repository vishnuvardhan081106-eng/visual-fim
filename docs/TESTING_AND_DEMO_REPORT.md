# Visual FIM Testing and Demonstration Report

This report provides a repeatable demonstration of the Visual FIM application against a controlled directory. Use only a folder that you own and are authorized to monitor.

## Demo environment

- Frontend: `http://127.0.0.1:8080`
- Backend: `http://127.0.0.1:8001`
- Test directory: `C:\FIM-Demo`
- Backend simulator: `backend/attack_simulator.py`

Create the test directory with these initial files before creating the baseline:

```text
C:\FIM-Demo\index.html
C:\FIM-Demo\login.html
C:\FIM-Demo\config.json
C:\FIM-Demo\notes.txt
```

Suggested initial contents:

`index.html`

```html
<!doctype html>
<html><body><h1>Demo site</h1></body></html>
```

`login.html`

```html
<!doctype html>
<html><body><form><input name="user"><button>Sign in</button></form></body></html>
```

`config.json`

```json
{"site_name":"Visual FIM Demo","maintenance":false}
```

`notes.txt`

```text
This file is part of the controlled FIM demonstration.
```

## Test preparation

1. Open `http://127.0.0.1:8080` and sign in.
2. Create a baseline for `C:\FIM-Demo`.
3. Confirm the file count, SHA-256 hashes, and intact baseline status.
4. Start monitoring for that baseline.
5. After each test, wait for the live alert. If an event is not displayed, use **Run scan**.

## Test cases

| Case | File operation | Expected severity | Expected dashboard result |
|---|---|---:|---|
| 1 | Normal content change | Low/medium | Modified alert with a diff |
| 2 | Suspicious code pattern | High | Modified alert with suspicious flag |
| 3 | New file | Medium/high | **New file** alert and new tree node |
| 4 | File deletion | Critical | Red critical deletion alert |
| 5 | Move/rename | Medium/high | One moved/renamed alert with both paths |
| 6 | Mass modification | Critical | Multiple alerts and burst activity |
| 7 | Approve change | Resolved | Alert becomes approved and hash is updated |
| 8 | Restore file | Resolved | Clean copy is written back to disk |

### Case 1: Normal modification

Open `notes.txt` and append this line:

```text
Approved content update for the weekly demonstration.
```

Expected result:

- The dashboard shows a **Modified** alert.
- The file’s SHA-256 hash changes.
- The diff view shows the added line.
- The event is normally low or medium severity.

Website effect: the monitored website itself changes only if the edited file is used by the website. The Visual FIM dashboard shows the change and allows an analyst to approve or restore it.

### Case 2: Suspicious modification

Open `login.html` and append this harmless test line:

```html
<script>const demoValue = eval("2 + 2");</script>
```

Expected result:

- A **Modified** alert is created.
- The diff shows the added script line.
- The alert includes an `eval(...)` suspicious-pattern flag.
- Severity is elevated compared with a normal content change.

Website effect: the browser executes the demo expression when the page loads. This is included only to exercise pattern detection; do not add real credential collection, network exfiltration, or destructive code.

### Case 3: Unexpected new file

Create `C:\FIM-Demo\updater.php` with:

```php
<?php
// Controlled suspicious-pattern test only.
exec('demo-command');
?>
```

Expected result:

- The alert is labelled **New file**.
- The new file appears in the file tree.
- The suspicious `exec(...)` pattern is reported.
- The dashboard shows the new file path and alert severity.

Website effect: a PHP file may be executable if the directory is served by a PHP-capable web server. For this demonstration, do not deploy or execute it; the FIM application only needs to detect and display it.

The same case can be generated with the simulator:

```powershell
cd "C:\Users\vishn\Desktop\MS SEP-DEC 26\Ethical Hacking\Capstone\Ethical Hacking Project\backend"
python attack_simulator.py --target "C:\FIM-Demo" --action drop
```

### Case 4: Deleted critical file

Delete `config.json` from `C:\FIM-Demo`.

Expected result:

- A **Deleted** alert appears.
- The alert is red and critical.
- The file tree marks the missing file.
- The alert can be restored from the stored clean copy.

Simulator version:

```powershell
python attack_simulator.py --target "C:\FIM-Demo" --action delete
```

Website effect: pages that depend on `config.json` may lose configuration or fail to load. The demonstration should show that the dashboard detects the deletion and restores the baseline copy.

### Case 5: Move or rename

Rename:

```text
C:\FIM-Demo\notes.txt
```

to:

```text
C:\FIM-Demo\renamed-notes.txt
```

Expected result:

- One **Moved / renamed** alert appears instead of unrelated delete/create alerts.
- The alert contains the original and destination paths.
- The file tree annotates both locations.

Website effect: links or configuration that refer to the old filename may break. The dashboard records the source and destination so the analyst can investigate the rename.

### Case 6: Mass modification

Run:

```powershell
python attack_simulator.py --target "C:\FIM-Demo" --action mass
```

The simulator appends a harmless marker to supported text files:

```html
<!-- ENCRYPTED_RANSOMWARE_MARKER -->
```

Expected result:

- Multiple modified-file alerts appear.
- The dashboard shows burst activity.
- The activity is treated as potentially critical/ransomware-like.
- Each file can be opened to inspect its diff.

Website effect: multiple pages or configuration files may change at once. The test demonstrates detection and does not encrypt or destroy data.

### Case 7: Approve a legitimate change

Use the normal modification from Case 1.

1. Open the alert.
2. Review the diff and hash change.
3. Select **Approve**.

Expected result:

- The alert status changes to approved.
- The observed SHA-256 becomes the trusted hash for that file.
- An approval action is recorded in the audit history.

### Case 8: Restore an unwanted change

Use the suspicious modification or deletion from Cases 2 or 4.

1. Open the alert.
2. Select **Restore**.
3. Confirm that the original file content is back on disk.

Expected result:

- The clean stored copy is restored.
- The alert status changes to restored.
- A restore action is recorded in the audit history.
- A follow-up scan no longer reports that same file as changed.

## Evidence to show during the presentation

Show these screens in order:

1. Authenticated dashboard.
2. Baseline file count and SHA-256 integrity status.
3. Running monitor status.
4. Live normal modification alert.
5. Diff view with suspicious flag.
6. New-file alert.
7. Red critical deletion alert.
8. Restore or approve action and audit history.
9. Generated PDF incident report.

## Generate the report

Select the relevant alerts in the dashboard and choose **Generate Report**. The PDF should include the alert IDs, event types, paths, severity, hashes, suspicious flags, diffs, timestamps, and analyst actions.

## Reset between demonstrations

For a clean repeatable run:

1. Stop monitoring.
2. Restore or recreate `C:\FIM-Demo`.
3. Delete the old baseline from the dashboard.
4. Create a fresh baseline.
5. Start monitoring again.

Never run the simulator against a production directory or a directory belonging to another person or organization.
