import { test, expect } from "@playwright/test";
import { pdfFixture } from "../fixtures.ts";

test("desktop: review a real upload, study a ranked topic and open its PDF citation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Revision overview" })).toBeVisible();
  await expect(page.getByText("Sample data")).toBeVisible();
  await page.getByRole("button", { name: "Study this topic" }).click();
  await expect(page.getByRole("heading", { name: "Revision answer" })).toBeVisible();
  await page.getByRole("button", { name: "Add materials", exact: true }).first().click();
  await page.getByLabel("Subject name").fill("Networks laboratory");
  await page.getByLabel("Course code").fill("CN");
  await page.getByRole("button", { name: "Create subject", exact: true }).click();
  const upload = page.getByRole("dialog", { name: "Add study materials" });
  await upload
    .getByLabel("Choose study files")
    .setInputFiles({
      name: "notes.pdf",
      mimeType: "application/pdf",
      buffer: pdfFixture([
        ["Computer networks"],
        ["Packet switching splits a message into independently routed packets."],
      ]),
    });
  await upload.getByRole("button", { name: "Import files" }).click();
  await expect(upload.getByText("Imported", { exact: true })).toBeVisible();
  await upload.getByRole("button", { name: "Past paper", exact: true }).click();
  await upload
    .getByLabel("Choose study files")
    .setInputFiles({
      name: "exam.pdf",
      mimeType: "application/pdf",
      buffer: pdfFixture([["1. Explain packet switching. [7 marks]"]]),
    });
  await upload.getByRole("button", { name: "Import files" }).click();
  await expect(upload.getByText("Imported", { exact: true })).toBeVisible();
  await upload.getByRole("button", { name: "Done" }).click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: /Question review/ })
    .click();
  await expect(page.getByText("Explain packet switching.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Marks", { exact: true }).fill("8");
  await page.getByLabel("Confirmed for ranking").check();
  await page.getByRole("button", { name: "Save question" }).click();
  await expect(page.getByText(/8 marks/)).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Revision priorities" }).click();
  await page.getByRole("button", { name: "Study Packet switching", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Revision answer" })).toBeVisible();
  await page.getByRole("button", { name: /notes\.pdf · p\. 2/ }).click();
  const reader = page.getByRole("dialog", { name: "Source reader" });
  await expect(reader.locator("mark")).toContainText("independently routed packets");
  await expect(reader.getByRole("link", { name: "Original PDF" })).toHaveAttribute(
    "href",
    /#page=2$/,
  );
  await reader.getByRole("button", { name: "Previous page" }).click();
  await expect(reader.getByText("Computer networks", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Revision question").fill("Describe mitochondrial cristae");
  await page.getByRole("button", { name: "Find answer" }).click();
  await expect(page.getByRole("heading", { name: "Insufficient evidence" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Subject workspace")).toContainText("CN");
  expect(errors).toEqual([]);
});
test("mobile: navigate by keyboard, switch views and read the overview without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Revision overview" })).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  const select = page.getByLabel("Subject workspace");
  await select.selectOption({ label: "OOSD · Sample" });
  const start = page.getByRole("button", { name: "Study this topic" });
  await expect(start).toBeVisible();
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Revision answer" })).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Source library" }).click();
  await expect(page.getByRole("heading", { name: "Source library" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("a revision session fits the selected budget and opens the question for its first topic", async ({
  page,
}) => {
  await page.goto("/#priorities");
  await page.getByLabel("Subject workspace").selectOption({ label: "OOSD · Sample" });
  await page.getByRole("navigation").getByRole("button", { name: "Revision priorities" }).click();
  const plan = page.locator("details").filter({ hasText: "Plan a revision session" });
  await plan.locator("summary").click();
  const time = plan.getByLabel("Time available");
  await expect(time).toHaveValue("180");
  await time.selectOption("60");
  const minutes = await plan.locator("li b").allTextContents();
  expect(minutes.reduce((sum, min) => sum + parseInt(min), 0)).toEqual(60);
  await plan.getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: "Revision answer" })).toBeVisible();
});
