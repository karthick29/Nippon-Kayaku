import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatDateTime } from '../src/lib/format';

/* The browser and the server can run in different zones. The formatters are
   built when their module loads, so the zone must be set before that: each zone
   gets a fresh child process, and the same instant has to render the same string
   in every one of them. */

const REPO = path.resolve(__dirname, '..');
const FORMAT_MODULE = path.join(REPO, 'src', 'lib', 'format.ts');

const SCRIPT = `import(${JSON.stringify(FORMAT_MODULE)}).then((mod) => {
  const m = mod.formatDate ? mod : mod.default;
  console.log(JSON.stringify([
    m.formatDate('2026-06-30T20:00:00Z'),
    m.formatDate('2026-07-01'),
    m.formatDateTime('2026-07-01T23:30:00Z'),
    m.formatDateTime('2026-07-02T05:00:00Z'),
  ]));
});`;

const EXPECTED = ['30 Jun 2026', '01 Jul 2026', '01 Jul 2026, 23:30 UTC', '02 Jul 2026, 05:00 UTC'];

describe('formatDate and formatDateTime', () => {
  for (const zone of ['UTC', 'Asia/Kolkata', 'America/New_York', 'Pacific/Kiritimati']) {
    it(`render the UTC wall clock when the process zone is ${zone}`, () => {
      const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', SCRIPT], {
        cwd: REPO,
        env: { ...process.env, TZ: zone },
        encoding: 'utf8',
      });
      assert.deepEqual(JSON.parse(out), EXPECTED);
    });
  }

  it('shows a dash for a missing or unreadable value', () => {
    assert.equal(formatDate(undefined), '—');
    assert.equal(formatDate(null), '—');
    assert.equal(formatDate('not a date'), '—');
    assert.equal(formatDateTime(''), '—');
    assert.equal(formatDateTime('not a date'), '—');
  });
});
