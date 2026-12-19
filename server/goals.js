// Goal arithmetic. Deliberately simple and transparent; no predictions of results.
function goalStats(g, now = new Date()) {
  const out = { assumptions: [] };
  const hasCur = g.current_value !== null && g.current_value !== undefined;
  if (!hasCur) { out.status = 'needs_current'; out.message = 'Add your current result to see the gap.'; return out; }
  out.gap = +(g.target_value - g.current_value).toFixed(2);
  out.progressPct = g.target_value > 0 ? Math.max(0, Math.min(100, +((g.current_value / g.target_value) * 100).toFixed(1))) : 0;
  if (out.gap <= 0) { out.status = 'achieved'; out.message = 'You are at or above this target. Focus on keeping it there.'; return out; }
  if (!g.target_date) { out.status = 'no_date'; out.message = 'Add a target date to see the required pace.'; return out; }
  const days = Math.ceil((new Date(g.target_date + 'T23:59:59') - now) / 864e5);
  out.daysLeft = days; out.weeksLeft = +(days / 7).toFixed(1);
  if (days <= 0) { out.status = 'past'; out.message = 'This target date has passed. Update the date or set a new goal.'; return out; }
  const weeks = Math.max(days / 7, 1 / 7);
  out.requiredPerWeek = +(out.gap / weeks).toFixed(2);
  const rel = (out.requiredPerWeek / (g.scale_max || 100)) * 100; // as % of the scale per week
  out.assumptions.push('Assumes steady improvement each week. Real progress is uneven and this is not a prediction of your result.');
  if (rel <= 0.75) { out.status = 'steady'; out.message = 'A steady pace should be enough: about ' + out.requiredPerWeek + ' ' + g.unit + ' per week.'; }
  else if (rel <= 2) { out.status = 'ambitious'; out.message = 'Ambitious but plausible with consistent work: about ' + out.requiredPerWeek + ' ' + g.unit + ' per week.'; }
  else { out.status = 'stretch'; out.message = 'This needs a very fast pace (' + out.requiredPerWeek + ' ' + g.unit + ' per week). Consider the milestones below, or a later date.'; }
  // Three evenly spaced milestones.
  out.milestones = [1, 2, 3].map((i) => {
    const d = new Date(now.getTime() + (days * 864e5 * i) / 3);
    return { date: d.toISOString().slice(0, 10), value: +(g.current_value + (out.gap * i) / 3).toFixed(1) };
  });
  return out;
}
module.exports = { goalStats };
