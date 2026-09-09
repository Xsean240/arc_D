// Read-only requests. Never reads the user's library or notes.
const samples = ['流浪地球', '霸王别姬', '活着', '千与千寻', '寄生虫', '花样年华', '阳光灿烂的日子', '宇宙探索编辑部', '路边野餐', '红辣椒', 'The Matrix', 'Dune', 'Crash', 'Little Women', '春天的故事', '漫长的季节', '琅琊榜', 'Breaking Bad', 'Dark', 'The Bear'];
const probes = [
  ['wikidata', 'https://www.wikidata.org/w/api.php?action=wbsearchentities&language=zh&uselang=zh&format=json&limit=3&search='],
  ['wikipedia', 'https://zh.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch='],
];
for (const [provider, base] of probes) {
  let failures = 0;
  for (const sample of samples) {
    const started = Date.now();
    try {
      const response = await fetch(base + encodeURIComponent(sample), { headers: { 'User-Agent': 'FilmJournal/0.1 (local personal metadata feasibility test)' }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const hits = provider === 'wikidata' ? data.search : data.query?.search;
      console.log(JSON.stringify({ provider, sample, ms: Date.now() - started, hits: hits?.map(x => ({ id: x.id ?? x.pageid, title: x.label ?? x.title, description: x.description })) ?? [], error: data.error?.info }));
      failures = 0;
    } catch (error) {
      failures++;
      console.log(JSON.stringify({ provider, sample, ms: Date.now() - started, error: error.message }));
      if (failures === 3) { console.log(JSON.stringify({ provider, remaining: samples.length - samples.indexOf(sample) - 1, status: 'not_tested_after_three_connection_failures' })); break; }
    }
  }
}
