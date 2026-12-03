import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getArg(name) {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === name && args[i + 1]) {
      return args[i + 1];
    }
    if (args[i].startsWith(`${name}=`)) {
      return args[i].slice(name.length + 1);
    }
  }
  return undefined;
}

const PORT = Number(getArg("--port") ?? process.env.PORT) || 3000;
const HOST = getArg("--host") ?? "0.0.0.0";
const isProduction = process.env.NODE_ENV === "production";

const app = express();

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

let viteServerPromise;

if (isProduction) {
  const distDir = path.resolve(__dirname, "frontend/dist");
  app.use(express.static(distDir));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
} else {
  viteServerPromise = import("vite").then(({ createServer }) =>
    createServer({
      configFile: path.resolve(__dirname, "frontend/vite.config.js"),
      root: path.resolve(__dirname, "frontend"),
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    }),
  );

  app.use(async (req, res, next) => {
    try {
      const vite = await viteServerPromise;
      vite.middlewares(req, res, next);
    } catch (err) {
      next(err);
    }
  });
}

const server = app.listen(PORT, HOST, () => {
  console.log(`KAPOTAB server listening on http://${HOST}:${PORT}`);
});

async function shutdown() {
  if (viteServerPromise) {
    try {
      const vite = await viteServerPromise;
      await vite.close();
    } catch {
      // ignore cleanup errors on shutdown
    }
  }
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
