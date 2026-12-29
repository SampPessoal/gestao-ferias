import { describe, expect, it } from "vitest";
import { urlModoSessao } from "./db";

describe("urlModoSessao", () => {
  it("troca a porta 6543 do pooler do Supabase por 5432", () => {
    expect(urlModoSessao("postgresql://u.abc:s3nh%40@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true"))
      .toBe("postgresql://u.abc:s3nh%40@aws-0-sa-east-1.pooler.supabase.com:5432/postgres");
  });
  it("não mexe em outros endereços", () => {
    expect(urlModoSessao("postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:5432/postgres")).toBeNull();
    expect(urlModoSessao("postgresql://u:p@db.railway.internal:5432/railway")).toBeNull();
    expect(urlModoSessao("lixo")).toBeNull();
  });
});
