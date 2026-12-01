import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDataset, SEED_NOW } from '../src/data/dataset';

const data = buildDataset();
const NOW = SEED_NOW.toISOString();
const NOW_MONTH = NOW.slice(0, 7);

describe('seeded timestamps', () => {
  it('never fall after SEED_NOW', () => {
    for (const p of data.products) {
      assert.ok(p.createdAt <= NOW, `product ${p.id} created ${p.createdAt}`);
      assert.ok(p.updatedAt <= NOW, `product ${p.id} updated ${p.updatedAt}`);
    }
    for (const c of data.companies) {
      assert.ok(c.createdAt <= NOW, `company ${c.id} created ${c.createdAt}`);
      assert.ok(c.updatedAt <= NOW, `company ${c.id} updated ${c.updatedAt}`);
    }
  });

  it('populate the newest month of the rolling trend, so its last bar is not zero', () => {
    assert.ok(data.products.some((p) => p.createdAt.startsWith(NOW_MONTH)), 'no product in the SEED_NOW month');
    assert.ok(data.companies.some((c) => c.createdAt.startsWith(NOW_MONTH)), 'no company in the SEED_NOW month');
  });

  it('spread products across every month of the 12-month window', () => {
    for (let back = 0; back < 12; back += 1) {
      const d = new Date(Date.UTC(SEED_NOW.getUTCFullYear(), SEED_NOW.getUTCMonth() - back, 1));
      const month = d.toISOString().slice(0, 7);
      assert.ok(data.products.some((p) => p.createdAt.startsWith(month)), `no product in ${month}`);
    }
  });
});

describe('seeded slugs', () => {
  it('are non-empty and unique across products and across companies', () => {
    const productSlugs = data.products.map((p) => p.slug);
    const companySlugs = data.companies.map((c) => c.slug);
    assert.ok(productSlugs.every((s) => s.length > 0));
    assert.ok(companySlugs.every((s) => s.length > 0));
    assert.equal(new Set(productSlugs).size, productSlugs.length);
    assert.equal(new Set(companySlugs).size, companySlugs.length);
  });
});

describe('equipment capacity', () => {
  const VESSEL_VOLUME = new Set(['kiloLab', 'pilotPlant', 'hydrogenation']);

  it('is set only for vessel-volume equipment, where it is the working volume', () => {
    for (const row of data.equipment) {
      if (row.capacity === undefined) continue;
      assert.ok(VESSEL_VOLUME.has(row.equipmentKey), `${row.id} has a capacity but is ${row.equipmentKey}`);
      assert.equal(row.capacity, row.specification, row.id);
    }
  });

  it('is never copied from a specification for any other capability', () => {
    const copied = data.equipment.filter((row) => !VESSEL_VOLUME.has(row.equipmentKey) && row.specification !== undefined);
    assert.ok(copied.length > 0, 'expected specification rows to exist');
    for (const row of copied) assert.equal(row.capacity, undefined, row.id);
  });
});

describe('audit trail', () => {
  it('records every status change as a move between two different statuses', () => {
    for (const log of data.auditLogs) {
      for (const [field, change] of Object.entries(log.changes ?? {})) {
        assert.notEqual(change.from, change.to, `${log.id} ${field}`);
      }
    }
  });
});

describe('determinism', () => {
  it('builds the same dataset every time', () => {
    assert.deepEqual(buildDataset(), data);
  });
});
