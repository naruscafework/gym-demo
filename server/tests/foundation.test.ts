import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { connectToDatabase } from "../src/config/db.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import { validateRequest } from "../src/middleware/validate.js";

test("GET /api/health returns foundation health status and security headers", async () => {
  const app = createApp();
  const server = app.listen(0);

  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get("x-content-type-options") === "nosniff");
    assert.equal(response.headers.get("x-powered-by"), null);

    const body = (await response.json()) as {
      status: string;
      service: string;
      database: { configured: boolean; state: string; stateCode: number };
    };
    assert.equal(body.status, "ok");
    assert.equal(body.service, "warrior-gym-api");
    assert.equal(typeof body.database.configured, "boolean");
    assert.equal(typeof body.database.state, "string");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test("CORS allows configured origin and blocks disallowed origin", async () => {
  const app = createApp();
  const server = app.listen(0);

  try {
    const { port } = server.address() as AddressInfo;

    const allowedRes = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: "http://localhost:5173" },
    });
    assert.equal(allowedRes.status, 200);
    assert.equal(
      allowedRes.headers.get("access-control-allow-origin"),
      "http://localhost:5173",
    );

    const blockedRes = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: "https://unauthorized.example" },
    });
    assert.equal(blockedRes.status, 403);
    const errBody = (await blockedRes.json()) as { code: string };
    assert.equal(errBody.code, "CORS_DENIED");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test("Unknown routes return structured 404 JSON", async () => {
  const app = createApp();
  const server = app.listen(0);

  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/api/non-existent`);
    assert.equal(response.status, 404);
    const body = (await response.json()) as { status: string; code: string };
    assert.equal(body.status, "error");
    assert.equal(body.code, "NOT_FOUND");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test("validateRequest returns structured 400 errors on invalid input", async () => {
  const app = express();
  app.use(express.json());
  app.post(
    "/probe",
    validateRequest({
      body: z.object({ email: z.email() }),
    }),
    (req, res) => {
      res.status(200).json({ ok: true, email: req.body.email });
    },
  );
  app.use(errorHandler);

  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;

    const bad = await fetch(`http://127.0.0.1:${port}/probe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email" }),
    });
    assert.equal(bad.status, 400);
    const badBody = (await bad.json()) as { code: string };
    assert.equal(badBody.code, "VALIDATION_ERROR");

    const good = await fetch(`http://127.0.0.1:${port}/probe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "coach@warriorgym.example" }),
    });
    assert.equal(good.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test("connectToDatabase returns null gracefully when MONGODB_URI is unset in test/dev", async () => {
  const result = await connectToDatabase();
  assert.equal(result, null);
});
