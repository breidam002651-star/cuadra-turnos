import { spawn } from "child_process";
import { existsSync } from "fs";
import path from "path";
import { rebalance, solveGreedy, type SolveInput } from "@/lib/solver";

export const runtime = "nodejs";

type Body = SolveInput & { mode?: string; employee_id?: string; date?: string };

export async function POST(request: Request) {
  const body = (await request.json()) as Body;
  const remote = await askRemote(body);
  if (remote) return Response.json(remote);
  const local = await askPython(body);
  if (local) return Response.json(local);
  if (body.mode === "rebalance" && body.employee_id && body.date) {
    return Response.json(rebalance(body, body.employee_id, body.date));
  }
  return Response.json(solveGreedy(body));
}

async function askRemote(body: Body) {
  const base = process.env.SOLVER_URL;
  if (!base) return null;
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}${body.mode === "rebalance" ? "/rebalance" : "/solve"}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(process.env.SOLVER_API_KEY ? { "x-api-key": process.env.SOLVER_API_KEY } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function askPython(body: Body) {
  const cli = path.join(process.cwd(), "..", "backend", "cli.py");
  if (!existsSync(cli)) return Promise.resolve(null);
  return new Promise<unknown>((resolve) => {
    const child = spawn("python3", [cli]);
    let out = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", () => resolve(null));
    child.on("close", (code) => {
      if (code !== 0 || !out) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(out));
      } catch {
        resolve(null);
      }
    });
    child.stdin.write(JSON.stringify(body));
    child.stdin.end();
  });
}
