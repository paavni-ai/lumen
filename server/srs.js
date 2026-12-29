// Spaced repetition (SM-2 variant). Ratings: 0 again, 1 hard, 2 good, 3 easy.
const { addDays } = require('./twin');
function schedule(card, rating, todayStr, exam) {
  let { ease, interval_days: iv, reps, lapses } = card;
  if (rating === 0) { reps = 0; lapses += 1; ease = Math.max(1.3, ease - 0.2); iv = 0; }
  else {
    if (rating === 1) { ease = Math.max(1.3, ease - 0.15); iv = reps === 0 ? 1 : Math.max(1, iv * 1.2); }
    else if (rating === 2) iv = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(1, iv * ease);
    else { ease += 0.15; iv = reps === 0 ? 3 : Math.max(2, iv * ease * 1.3); }
    reps += 1;
  }
  iv = Math.round(iv * 10) / 10;
  // Optional last pre-exam pass. Keep the learned interval for future scheduling.
  const normal = addDays(todayStr, Math.round(iv));
  const before = exam && exam > addDays(todayStr, 1) && normal >= exam ? addDays(exam, -1) : null;
  return { ease, interval_days: iv, reps, lapses, due_at: before || normal };
}
module.exports = { schedule };
