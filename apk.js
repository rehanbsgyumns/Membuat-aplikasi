// Server Rehanbuild: token GitHub aman di sini, tidak pernah dikirim ke browser
module.exports = async (req, res) => {
  const { GITHUB_TOKEN, GITHUB_REPO, KODE_AKSES } = process.env;
  const out = (c, o) => res.status(c).json(o);
  if (!GITHUB_TOKEN || !GITHUB_REPO || !KODE_AKSES) return out(500, { error: 'Server belum disetel: GITHUB_TOKEN, GITHUB_REPO, KODE_AKSES' });
  if (req.headers['x-kode'] !== KODE_AKSES) return out(401, { error: 'Kode akses salah' });
  const gh = (path, opt = {}) => fetch('https://api.github.com/repos/' + GITHUB_REPO + path, {
    ...opt, headers: { Authorization: 'Bearer ' + GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'rehanbuild', ...opt.headers }
  });
  try {
    if (req.method === 'POST') {
      if (!Buffer.isBuffer(req.body) || !req.body.length) return out(400, { error: 'File kosong' });
      const id = 'app-' + Date.now();
      const r = await gh('/contents/builds/' + id + '.zip', { method: 'PUT', body: JSON.stringify({ message: id, content: req.body.toString('base64') }) });
      const j = await r.json();
      return r.ok ? out(200, { id, sha: j.commit.sha }) : out(502, { error: 'GitHub: ' + j.message });
    }
    const { id, sha, dl } = req.query;
    if (!/^app-\d+$/.test(id || '') || !/^[0-9a-f]{40}$/.test(sha || '')) return out(400, { error: 'Permintaan tidak valid' });
    const rel = await gh('/releases/tags/' + id);
    if (rel.ok) {
      const asset = (await rel.json()).assets[0];
      if (asset) {
        if (!dl) return out(200, { status: 'selesai' });
        const a = await gh('/releases/assets/' + asset.id, { redirect: 'manual', headers: { Accept: 'application/octet-stream' } });
        return out(200, { url: a.headers.get('location') });
      }
    }
    const run = ((await (await gh('/actions/runs?head_sha=' + sha)).json()).workflow_runs || [])[0];
    if (!run) return out(200, { status: 'antre' });
    if (run.status === 'completed' && run.conclusion !== 'success') {
      const jobs = (await (await gh('/actions/runs/' + run.id + '/jobs')).json()).jobs || [];
      const step = jobs.flatMap(x => x.steps || []).find(s => s.conclusion === 'failure');
      return out(200, { status: 'gagal', error: 'Gagal di langkah: ' + (step ? step.name : run.conclusion) });
    }
    return out(200, { status: run.status === 'queued' ? 'antre' : 'dirakit' });
  } catch (e) { return out(500, { error: e.message }); }
};
