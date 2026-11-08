/**
 * Integration test of the SQL migration on PGlite (embedded Postgres + pgvector + unaccent).
 * Simulates the Supabase bits we rely on: auth.users, auth.uid(), the `authenticated` role.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

const MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");
const ALICE = "00000000-0000-4000-8000-00000000000a";
const BOB = "00000000-0000-4000-8000-00000000000b";

let db: PGlite;

/** Deterministic unit vector pointing mostly at axis `i`. */
const vec = (i: number) => `[${Array.from({ length: 768 }, (_, k) => (k === i ? 1 : 0.001)).join(",")}]`;

async function as<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role;");
  }
}

beforeAll(async () => {
  db = new PGlite({ extensions: { vector, unaccent } });
  // Supabase stubs
  await db.exec(`
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    insert into auth.users values ('${ALICE}'), ('${BOB}');
  `);
  for (const f of fs.readdirSync(MIGRATIONS).sort()) {
    await db.exec(fs.readFileSync(path.join(MIGRATIONS, f), "utf8"));
  }
  await db.exec(`
    grant usage on schema public, extensions to authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;
  `);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("migration 0001 (PGlite)", () => {
  let docId = "";

  it("creates a document with defaults under RLS", async () => {
    const res = await as(ALICE, () =>
      db.query<{ id: string; status: string; user_id: string }>(
        `insert into public.documents (title, kind, size_bytes, unit_count) values ('Giáo trình', 'pdf', 100, 3) returning id, status, user_id`,
      ),
    );
    docId = res.rows[0].id;
    expect(res.rows[0]).toMatchObject({ status: "uploaded", user_id: ALICE });
  });

  it("stores chunks and finds them with hybrid search, including queries without diacritics", async () => {
    await as(ALICE, () =>
      db.exec(`
        insert into public.chunks (document_id, user_id, chunk_index, unit_start, unit_end, content, content_hash, embedding) values
        ('${docId}', '${ALICE}', 1000, 1, 1, 'Học máy là một nhánh của trí tuệ nhân tạo.', 'h1', '${vec(0)}'),
        ('${docId}', '${ALICE}', 2000, 2, 2, 'Hồi quy tuyến tính dùng sai số bình phương trung bình.', 'h2', '${vec(1)}'),
        ('${docId}', '${ALICE}', 3000, 3, 3, 'Đạo hàm và lan truyền ngược trong mạng nơ-ron.', 'h3', '${vec(2)}');
      `),
    );
    // keyword-only match (query embedding points elsewhere), typed WITHOUT diacritics
    const kw = await as(ALICE, () =>
      db.query<{ chunk_index: number }>(`select chunk_index from public.hybrid_search($1, $2, $3::extensions.vector)`, [
        docId,
        "hoi quy tuyen tinh",
        vec(2),
      ]),
    );
    expect(kw.rows[0].chunk_index).toBe(2000); // full-text + semantic fused; FTS hit wins
    // "đ" → "d" via unaccent
    const d = await as(ALICE, () =>
      db.query<{ chunk_index: number }>(`select chunk_index from public.hybrid_search($1, $2, $3::extensions.vector, 1)`, [
        docId,
        "dao ham",
        vec(0),
      ]),
    );
    expect(d.rows[0].chunk_index).toBe(3000);
    // semantic-only match
    const sem = await as(ALICE, () =>
      db.query<{ chunk_index: number }>(`select chunk_index from public.hybrid_search($1, $2, $3::extensions.vector, 1)`, [
        docId,
        "zzzz",
        vec(0),
      ]),
    );
    expect(sem.rows[0].chunk_index).toBe(1000);
  });

  it("isolates users with RLS (Bob sees nothing of Alice)", async () => {
    const docs = await as(BOB, () => db.query(`select * from public.documents`));
    expect(docs.rows).toHaveLength(0);
    const hits = await as(BOB, () =>
      db.query(`select * from public.hybrid_search($1, 'hoc may', $2::extensions.vector)`, [docId, vec(0)]),
    );
    expect(hits.rows).toHaveLength(0);
    await expect(
      as(BOB, () =>
        db.exec(
          `insert into public.chunks (document_id, user_id, chunk_index, unit_start, unit_end, content, content_hash) values ('${docId}', '${ALICE}', 9, 1, 1, 'x', 'x')`,
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("deletes chunks overlapping given units", async () => {
    await as(ALICE, () =>
      db.exec(
        `insert into public.chunks (document_id, user_id, chunk_index, unit_start, unit_end, content, content_hash) values ('${docId}', '${ALICE}', 4000, 1, 3, 'gộp', 'h4')`,
      ),
    );
    await as(ALICE, () => db.query(`select public.delete_chunks_for_units($1, $2)`, [docId, [2]]));
    const left = await as(ALICE, () =>
      db.query<{ chunk_index: number }>(`select chunk_index from public.chunks order by chunk_index`),
    );
    expect(left.rows.map((r) => r.chunk_index)).toEqual([1000, 3000]);
  });

  it("rejects invalid status values", async () => {
    await expect(
      as(ALICE, () => db.exec(`update public.documents set status = 'weird' where id = '${docId}'`)),
    ).rejects.toThrow(/check constraint/);
  });
});

