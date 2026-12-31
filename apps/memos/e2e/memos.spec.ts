import { expect, test, type Page } from "@playwright/test";

/** Returns from my-auth with a code, without visiting it. */
async function signIn(page: Page, next: string) {
  const response = await page.request.get(`/auth/sign-in?next=${next}`, { maxRedirects: 0 });
  const state = new URL(response.headers().location).searchParams.get("state");
  await page.goto(`/auth/callback?code=code&state=${state}`);
}

test("visitors read the public memos and load the rest on scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("The harbour lights came on early.")).toBeVisible();
  await expect(page.getByText("A private note")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("my memos");
  await expect(page.locator("meta[property='og:image']")).toHaveAttribute("content", /\/og\.png$/);
  await expect(async () => {
    await page.mouse.wheel(0, 4000);
    await expect(page.getByText("Walk number 30", { exact: true })).toBeVisible({ timeout: 500 });
  }).toPass();
});

test("phones show the same timeline without the rail", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByText("The harbour lights came on early.")).toBeVisible();
  await expect(page.locator(".timeline-rail")).toBeHidden();
});

test("searching narrows the memos", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const search = page.getByPlaceholder("Search...", { exact: true });
  await search.fill("harbour");
  await expect(page).toHaveURL(/harbour/);
  await expect(search).toBeFocused();
  await expect(page.getByText("The harbour lights came on early.")).toBeVisible();
  await expect(page.getByText("Walk number 1", { exact: true })).toHaveCount(0);
});

test("a memo has its own page", async ({ page }) => {
  const memo = "00000000-0000-4000-8000-000000000001";
  await page.goto(`/memo/${memo}`);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(`/memo/${memo}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    `https://memos.kawa.ee/memo/${memo}`,
  );
  await expect(page.getByText("The harbour lights came on early.")).toBeVisible();
  await expect(page.getByText("Walk number 1", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "My Memos" }).click();
  await expect(page).toHaveURL(`/#memo-${memo}`);
  await expect(page.locator(`#memo-${memo}`)).toBeInViewport();
  const missing = await page.goto("/memo/00000000-0000-4000-8000-000000000099");
  expect(missing!.status()).toBe(404);
});

test("the theme choice survives a reload", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
});

test("owner pages send visitors home", async ({ page }) => {
  await page.goto("/chat");
  await expect(page).toHaveURL("/");
});

test("the owner signs in and sees private and archived memos", async ({ page }) => {
  await signIn(page, "/");
  await expect(page.getByText("A private note")).toBeVisible();
  await page.goto("/archive");
  await expect(page.getByText("An archived memo")).toBeVisible();
});

test("typing # completes a tag in a new memo", async ({ page }) => {
  await signIn(page, "/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /click to write/ }).click();
  const memo = page.getByRole("textbox", { name: "Memo" });
  await memo.pressSequentially("A walk #ha");
  await expect(page.getByRole("option", { name: "harbour" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(memo).toHaveValue("A walk #harbour ");
});

test("deleting a memo asks first and reports a failure", async ({ page }) => {
  await page.route("**/api/memos/*", (route) =>
    route.fulfill({ status: 500, json: { error: "Vesper is away" } }),
  );
  await signIn(page, "/");
  await page.waitForLoadState("networkidle");
  await page.locator("[data-memo-id]").first().hover();
  await page.getByRole("button", { name: "Delete memo" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Delete this memo?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await page.locator("[data-memo-id]").first().hover();
  await page.getByRole("button", { name: "Delete memo" }).first().click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Vesper is away")).toBeVisible();
  await expect(dialog).toBeHidden();
});

test("the chat draws diagrams from the agent's tools", async ({ page }) => {
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      contentType: "application/x-ndjson",
      body: [
        { type: "assistant-step" },
        {
          type: "tool-input",
          toolCallId: "1",
          toolName: "render_mermaid",
          input: { title: "Evening walk", code: "flowchart LR\n  A[Harbour] --> B[Castle]" },
        },
        {
          type: "tool-output",
          toolCallId: "1",
          output: { title: "Evening walk", code: "flowchart LR\n  A[Harbour] --> B[Castle]" },
        },
        { type: "text-delta", delta: "Here is the **route**." },
        { type: "finish" },
      ]
        .map((event) => `${JSON.stringify(event)}\n`)
        .join(""),
    }),
  );
  await signIn(page, "/chat");
  await page.waitForLoadState("networkidle");
  await page.getByRole("textbox", { name: "Message…" }).fill("Where did I walk?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Here is the route.")).toBeVisible();
  const diagram = page.getByRole("img", { name: "Evening walk" });
  await expect(diagram.getByText("Harbour")).toBeVisible();
  await expect(diagram.getByText("Castle")).toBeVisible();
});

test("unknown pages offer the way home", async ({ page }) => {
  const missing = "/memo/00000000-0000-4000-8000-000000000099";
  expect((await page.request.get(missing)).status()).toBe(404);
  await page.goto(missing);
  await expect(page.getByText("Memo not found.")).toBeVisible();
  await page.getByRole("link", { name: "My Memos" }).click();
  await expect(page).toHaveURL("/");
});

test("the Worker refuses cross-site forms and MCP event streams", async ({ request }) => {
  const send = (origin: string) =>
    request.post("/auth/sign-out", { form: { a: "1" }, headers: { origin } });
  expect((await send("https://evil.example")).status()).toBe(403);
  expect((await send(new URL((await request.get("/robots.txt")).url()).origin)).status()).toBe(200);
  expect((await request.get("/api/mcp")).status()).toBe(405);
});
