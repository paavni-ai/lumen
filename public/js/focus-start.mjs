// Only retry a definitively rejected snapshot write. Never guess whether a timed-out save landed.
export async function startFocus(api, userId, details, active) {
  const payload = { ...details, expected_user: userId };
  for (let attempt = 0; ; attempt++) {
    try {
      return await api.post('/api/focus/start', payload);
    } catch (error) {
      if (error.status !== 409 || error.data?.code !== 'snapshot_conflict' ||
          !Number.isInteger(userId) || !payload.client_id || attempt >= 3 || !active()) throw error;
      // Spread simultaneous starts over successively wider windows.
      const delay = (100 + Math.random() * 300) * 2 ** attempt;
      await new Promise(resolve => setTimeout(resolve, delay));
      if (!active()) throw error;
    }
  }
}
