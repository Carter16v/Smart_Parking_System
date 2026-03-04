import { Router } from "express";
import fs from "fs";
import path from "path";
import { exec } from "child_process";
import { requireAuth } from "../middleware/auth.js";
import { env } from "../env.js";

export const backupRouter = Router();
const adminOnly = requireAuth(["ADMIN"]);

backupRouter.post("/", adminOnly, (req, res) => {
  const cmd = env.BACKUP_COMMAND;
  if (!cmd) {
    res.status(501).json({ error: "Backup not configured (BACKUP_COMMAND)" });
    return;
  }
  exec(cmd, { maxBuffer: 50 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) {
      res.status(500).json({ error: "Backup failed", details: stderr || err.message });
      return;
    }
    const filename = stdout.trim().split("\n").pop()?.trim() || "backup";
    res.json({ ok: true, path: filename, message: "Backup completed. Use Download backup if BACKUP_OUTPUT_PATH is set." });
  });
});

backupRouter.get("/download", adminOnly, (req, res) => {
  const filePath = env.BACKUP_OUTPUT_PATH;
  if (!filePath) {
    res.status(501).json({ error: "Backup download not configured (BACKUP_OUTPUT_PATH)" });
    return;
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    res.status(404).json({ error: "Backup file not found" });
    return;
  }
  const name = path.basename(resolved);
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.setHeader("Content-Type", "application/octet-stream");
  const stream = fs.createReadStream(resolved);
  stream.pipe(res);
});
