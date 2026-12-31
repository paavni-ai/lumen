# Paired practice on a phone

## If a save fails

Keep the question open. When your connection returns, choose **Retry save** to resubmit the same rating and mistake-log preference. Changing the checkbox removes the old retry option. Choose a rating again to use the updated preference. If the server already recorded the same rating, it preserves the original settings and deadline. A retry cannot change the original log choice.

**Back to practice** asks before discarding a non-empty scratch answer. Cancel keeps it on screen. Availability checks leave an open question alone and retain search and status filters on the overview.

The scratch answer exists only on the current screen. It is not part of the rating request. Saving successfully, refreshing, navigating away, closing the tab or losing the browser process can discard the text. This is not persistent offline storage.

## Local checks

- `node test/e2e_paired_recovery.js` checks the 320-pixel layout, discard confirmation, delayed availability responses, search, status and retry after a committed save loses its original reply.
- `node test/paired_interruption.js` holds a 360-pixel Chrome page offline for 25 minutes before retrying. Use `--quick` for a short check. It uses a synthetic account and blocks only that browser context.
- `node --test test/paired-practice.test.js` checks server behavior including duplicate ratings, deadlines and mistake counting.
