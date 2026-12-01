import { describe, expect, it, vi } from "vitest";

const consultas = { n: 0 };
vi.mock("./db", async (orig) => ({
  ...(await orig<typeof import("./db")>()),
  getSystemUserById: async (id: number) => { consultas.n++; return { id, nome: "João", email: "j@x.com", role: "admin", ativo: true, sessionVersion: 0 }; },
}));
vi.mock("./systemSession", async (orig) => ({
  ...(await orig<typeof import("./systemSession")>()),
  verifySystemSessionToken: () => ({ id: 1, sessionVersion: 0 }),
  isSystemSessionCurrent: () => true,
}));
import { getSystemUserFromRequest } from "./systemUsersRouter";

describe("checagem de login", () => {
  it("uma consulta por requisição; requisição nova consulta de novo (revogação imediata)", async () => {
    const req1 = { headers: { authorization: "Bearer abc" } };
    const [a, b] = await Promise.all([getSystemUserFromRequest(req1), getSystemUserFromRequest(req1)]);
    await getSystemUserFromRequest(req1);
    expect(a?.id).toBe(1); expect(b?.id).toBe(1);
    expect(consultas.n).toBe(1);
    await getSystemUserFromRequest({ headers: { authorization: "Bearer abc" } });
    expect(consultas.n).toBe(2);
  });
});
