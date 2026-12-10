import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function readSql(filename: string): string {
  return fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', filename), 'utf8');
}

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe('Database & Security Audit', () => {
  const schemaSql = readSql('001_initial_schema.sql');
  const rlsSql = readSql('002_rls_policies.sql');
  const fnSql = readSql('003_functions_and_triggers.sql');
  const storageSql = readSql('004_storage_and_realtime.sql');

  it('defines all 9 required tables with RLS enabled on every table', () => {
    const tables = [
      'profiles',
      'categories',
      'auctions',
      'auction_images',
      'bids',
      'watchlist',
      'notifications',
      'reports',
      'payments',
    ];

    for (const table of tables) {
      expect(schemaSql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}`, 'i'));
      expect(rlsSql).toMatch(new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`, 'i'));
    }
  });

  it('enforces immutable bids and prevents direct client inserts/updates/deletes', () => {
    expect(rlsSql).toMatch(/REVOKE INSERT, UPDATE, DELETE ON public\.bids FROM anon, authenticated/i);
    expect(fnSql).toMatch(/CREATE TRIGGER trg_prevent_bid_mutation/i);
  });

  it('implements atomic row-locked place_bid with self-bid rejection and increment checks', () => {
    expect(fnSql).toMatch(/CREATE OR REPLACE FUNCTION public\.place_bid/i);
    expect(fnSql).toMatch(/FOR UPDATE/i);
    expect(fnSql).toMatch(/v_auction\.seller_id = v_user_id/i);
    expect(fnSql).toMatch(/v_auction\.minimum_increment/i);
    expect(fnSql).toMatch(/REVOKE ALL ON FUNCTION public\.place_bid.*FROM PUBLIC, anon/i);
    expect(fnSql).toMatch(/GRANT EXECUTE ON FUNCTION public\.place_bid.*TO authenticated/i);
  });

  it('prevents users from escalating themselves to admin', () => {
    expect(rlsSql).toMatch(/raw_app_meta_data/i);
    expect(fnSql).toMatch(/cannot assign admin role/i);
    expect(fnSql).toMatch(/IF NOT public\.is_admin\(\)/i);
  });

  it('uses idempotent SKIP LOCKED auction closure and storage path isolation', () => {
    expect(fnSql).toMatch(/FOR UPDATE SKIP LOCKED/i);
    expect(fnSql).toMatch(/ON CONFLICT \(auction_id\) DO NOTHING/i);
    expect(storageSql).toMatch(/product-images/i);
    expect(storageSql).toMatch(/storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/i);
  });

  it('never leaks Supabase service-role secrets into frontend src/', () => {
    const srcFiles = collectSourceFiles(path.join(ROOT, 'src')).filter(
      (f) => !f.endsWith('securityAudit.test.ts')
    );
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
      expect(content).not.toMatch(/service_role/);
    }
  });
});
