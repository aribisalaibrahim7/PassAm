import { expect, test } from "@playwright/test";

test("offline quiz completion, reload persistence, and reconnect sync", async ({
  page,
  context,
}) => {
  // 1. Enter Demo Mode via /login
  await page.goto("/login");
  await page.getByRole("button", { name: /Instant One-Tap Demo Login/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 15_000, waitUntil: "load" });

  // 2. Seed a realistic downloaded practice pack in IndexedDB (mirrors downloading while online)
  await page.goto("/quizzes");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("passam_offline_v1");
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("packs")) {
          db.createObjectStore("packs", { keyPath: "quizId" });
        }
        if (!db.objectStoreNames.contains("resources")) {
          db.createObjectStore("resources", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("attempts")) {
          db.createObjectStore("attempts", { keyPath: "clientAttemptId" });
        }
        if (!db.objectStoreNames.contains("outbox")) {
          db.createObjectStore("outbox", { keyPath: "clientAttemptId" });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("packs", "readwrite");
        tx.objectStore("packs").put({
          quizId: "e2e-offline-pack-1",
          subjectId: null,
          version: 1,
          downloadedAt: new Date().toISOString(),
          isLocalDraft: true,
          quiz: {
            id: "e2e-offline-pack-1",
            title: "E2E Offline CSC 301 Drill",
            mode: "practice",
            duration_seconds: null,
            version: 1,
          },
          questions: [
            {
              id: "e2e-q1",
              quiz_id: "e2e-offline-pack-1",
              topic_id: null,
              type: "objective",
              prompt: "Which algorithm suffers from the convoy effect?",
              options: ["Round Robin", "FCFS", "SJF", "Priority"],
              difficulty: "easy",
              position: 0,
              key: {
                correct_option: 1,
                sample_answer: null,
                explanation: "FCFS queues short jobs behind long CPU bursts.",
              },
            },
          ],
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
      req.onerror = () => reject(req.error);
    });
  });

  await page.reload();
  await expect(page.getByText("E2E Offline CSC 301 Drill")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  // 3. Go offline and complete the quiz
  await context.setOffline(true);
  await expect(page.getByText("Offline Mode", { exact: true })).toBeVisible();
  await Promise.all([
    page.waitForURL("**/take?quiz=e2e-offline-pack-1", { waitUntil: "commit" }),
    page.getByRole("link", { name: /Take Quiz/i }).first().click(),
  ]);

  await expect(page.getByText("Which algorithm suffers from the convoy effect?")).toBeVisible();
  await page.getByRole("button", { name: /b\.\s*FCFS/i }).click();
  await page.waitForFunction(async () => {
    const request = indexedDB.open("passam_offline_v1");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    try {
      const transaction = db.transaction("attempts", "readonly");
      const records = await new Promise<
        Array<{ answers?: Record<string, { selected_option: number | null }> }>
      >((resolve, reject) => {
        const getRequest = transaction.objectStore("attempts").getAll();
        getRequest.onsuccess = () => resolve(getRequest.result);
        getRequest.onerror = () => reject(getRequest.error);
      });

      return records.some((record) => record.answers?.["e2e-q1"]?.selected_option === 1);
    } finally {
      db.close();
    }
  });

  // Reload mid-quiz while still offline to prove IndexedDB autosave durability
  await page.reload();
  await expect(page.getByText("Which algorithm suffers from the convoy effect?")).toBeVisible();
  await expect(page.getByRole("button", { name: /b\.\s*FCFS/i })).toHaveAttribute(
    "aria-pressed",
    "true"
  );

  // Close the tab completely and reopen /take while offline to verify session/app restart durability
  await page.close();
  const reopenedPage = await context.newPage();
  await reopenedPage.goto("/take?quiz=e2e-offline-pack-1", { waitUntil: "load" });
  await expect(reopenedPage.getByText("Offline mode · Saved packs available")).toBeVisible();
  await expect(reopenedPage.getByText("Which algorithm suffers from the convoy effect?")).toBeVisible();
  await expect(reopenedPage.getByRole("button", { name: /b\.\s*FCFS/i })).toHaveAttribute(
    "aria-pressed",
    "true"
  );

  await Promise.all([
    reopenedPage.waitForURL("**/results?attempt=*", { waitUntil: "commit" }),
    reopenedPage.getByRole("button", { name: /Submit Quiz/i }).click(),
  ]);
  await expect(reopenedPage.getByText("1/1")).toBeVisible();
  await expect(reopenedPage.getByText("100%")).toBeVisible();
  await expect(
    reopenedPage.getByText(/Saved on device · Will sync automatically/i)
  ).toBeVisible();

  // 4. Restore connectivity cleanly
  await context.setOffline(false);
  await expect(reopenedPage.getByText("Offline", { exact: true })).toBeHidden({
    timeout: 10_000,
  });
});
