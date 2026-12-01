import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMemory } from './support/repo';

const ACTOR = { id: 'usr-001', name: 'Ananya Iyer' };

test('pageAuditLogs walks more than 200 entries with no gaps and no duplicates', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();

  // The seed holds 40 audit rows. Write 230 more, so the trail passes 200 entries.
  const written: string[] = [];
  for (let i = 0; i < 230; i += 1) {
    const entry = await repo.recordAudit({
      action: 'UPDATE',
      entity: 'product',
      entityId: 'prd-001',
      entityLabel: `Paging ${i}`,
      actorId: ACTOR.id,
      actorName: ACTOR.name,
      summary: `Paging write ${i}`,
    });
    written.push(entry.id);
  }

  const all = await repo.listAuditLogs(100_000);
  const total = all.length;
  assert.ok(total > 200, `expected more than 200 entries, got ${total}`);
  assert.equal(total, 40 + 230);

  const pageSize = 100;
  const pageCount = Math.ceil(total / pageSize);
  const pages = [];
  for (let page = 1; page <= pageCount; page += 1) {
    pages.push(await repo.pageAuditLogs({ page, pageSize }));
  }

  for (const p of pages) {
    assert.equal(p.total, total);
    assert.equal(p.pageCount, pageCount);
    assert.equal(p.pageSize, pageSize);
  }

  // Concatenated, the pages are exactly the trail in its order: no gaps, no duplicates.
  const walked = pages.flatMap((p) => p.rows.map((r) => r.id));
  assert.equal(walked.length, total);
  assert.equal(new Set(walked).size, total);
  assert.deepEqual(walked, all.map((r) => r.id));

  // Newest first: page 1 holds the last 100 writes, newest at the top; page 2 the 100 before them.
  assert.deepEqual(pages[0].rows.map((r) => r.id), written.slice(130).reverse());
  assert.deepEqual(pages[1].rows.map((r) => r.id), written.slice(30, 130).reverse());
});

test('pageAuditLogs: a page past the end is empty and still reports the real total', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  for (let i = 0; i < 230; i += 1) {
    await repo.recordAudit({
      action: 'UPDATE',
      entity: 'product',
      entityId: 'prd-001',
      entityLabel: `Paging ${i}`,
      actorId: ACTOR.id,
      actorName: ACTOR.name,
      summary: `Paging write ${i}`,
    });
  }
  const total = (await repo.listAuditLogs(100_000)).length;

  const beyond = await repo.pageAuditLogs({ page: 99, pageSize: 100 });
  assert.deepEqual(beyond.rows, []);
  assert.equal(beyond.total, total);
  assert.equal(beyond.pageCount, Math.ceil(total / 100));
  assert.equal(beyond.page, 99);
});

test('pageAuditLogs: entityId narrows both the rows and the total', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  for (let i = 0; i < 60; i += 1) {
    await repo.recordAudit({
      action: 'UPDATE',
      entity: 'product',
      entityId: i % 2 === 0 ? 'prd-001' : 'prd-002',
      entityLabel: `Paging ${i}`,
      actorId: ACTOR.id,
      actorName: ACTOR.name,
      summary: `Paging write ${i}`,
    });
  }
  const forEntity = (await repo.listAuditLogs(100_000)).filter((l) => l.entityId === 'prd-001');

  const first = await repo.pageAuditLogs({ page: 1, pageSize: 10, entityId: 'prd-001' });
  assert.equal(first.total, forEntity.length);
  assert.deepEqual(first.rows.map((r) => r.id), forEntity.slice(0, 10).map((r) => r.id));
  assert.ok(first.rows.every((r) => r.entityId === 'prd-001'));
});

test('pageAuditLogs guards its input: page below 1 is page 1, pageSize is kept within 1 to 200', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const guarded = await repo.pageAuditLogs({ page: 0, pageSize: 1000 });
  assert.equal(guarded.page, 1);
  assert.equal(guarded.pageSize, 200);
  const tiny = await repo.pageAuditLogs({ page: 2, pageSize: 0 });
  assert.equal(tiny.pageSize, 1);
  assert.equal(tiny.page, 2);
});
