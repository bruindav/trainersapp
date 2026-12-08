// Fix: fix-39 — e2e: een tweede trainingsplan inlezen uit Word en ertussen wisselen
import { expect, test } from '@playwright/test'

test('een trainingsplan inlezen uit een Word-document', async ({ page }) => {
  await page.goto('/jaarplan')
  await expect(
    page.getByRole('heading', { name: 'Trainingsplan', level: 1 }),
  ).toBeVisible()

  // Er is al één plan (sept–dec); lees het tweede in.
  await page.getByRole('button', { name: 'Plan inlezen (Word)' }).click()
  const dialoog = page.getByRole('dialog', {
    name: 'Trainingsplan inlezen uit Word',
  })
  await dialoog
    .locator('#plan-bestand')
    .setInputFiles('e2e/bestanden/trainingsopbouw-dec2026-jul2027.docx')

  // De app laat zien wat hij gevonden heeft, voordat er iets wordt opgeslagen.
  await expect(dialoog.getByLabel('Naam van het plan')).toHaveValue(
    /^Dec 2026 – Jul 2027/,
  )
  const fases = dialoog.getByRole('list', { name: 'Gevonden fases' })
  await expect(fases.getByRole('listitem')).toHaveCount(10)
  await expect(fases).toContainText(
    'Herstel en vasthouden (rond de feestdagen)',
  )

  await dialoog
    .getByLabel('Naam van het plan')
    .fill('Dec 2026 – jul 2027 · naar Cardiff')
  await dialoog
    .getByRole('button', { name: 'Toevoegen als nieuw plan' })
    .click()

  // Het nieuwe plan staat naast het oude en is meteen gekozen.
  const plannen = page.getByRole('tablist', { name: 'Trainingsplannen' })
  await expect(plannen.getByRole('tab')).toHaveCount(2)
  await expect(
    plannen.getByRole('tab', { name: 'Dec 2026 – jul 2027 · naar Cardiff' }),
  ).toHaveAttribute('aria-selected', 'true')

  // Terug naar het eerste plan.
  await plannen.getByRole('tab', { name: /Sept–dec 2026/ }).click()
  await expect(
    plannen.getByRole('tab', { name: /Sept–dec 2026/ }),
  ).toHaveAttribute('aria-selected', 'true')
})
